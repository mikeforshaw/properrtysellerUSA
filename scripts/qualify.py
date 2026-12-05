"""Attach parcel-matched seller evidence and candidate single-family comparable sales."""
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import json
import math
import re
from statistics import median
from urllib import parse, request, robotparser
from refresh import CLE, OUT, UA, clean, date_ms, records, utcnow

PUBLIC = 'https://public-sctn.epropertyplus.com'
LAND = '/landmgmtpub/remote/public/property/'
def positive(x):
    return isinstance(x,(int,float)) and math.isfinite(x) and x>0

def catalog(row):
    parcel=row['id'].removeprefix('sclb-')
    # The assessor prints block, optional sub-block, lot and optional suffix separately.
    match=re.fullmatch(r'([A-Z0-9]{6}) ([A-Z]?)(\d{5})([A-Z]?)',parcel)
    if not match:return None
    key=match[1]+(match[2] or '').rjust(2,'0')+match[3]+(match[4] or '0')
    body=parse.urlencode({'parcelNumber':key,'customFields':json.dumps(['d_custom_0009','s_custom_0044','s_custom_0049'])}).encode()
    req=request.Request(PUBLIC+LAND+'getPublishedPropertyByParcelNumber',data=body,headers={'User-Agent':UA})
    with request.urlopen(req,timeout=18) as res: result=json.load(res)
    prop=result.get('returnVal') or {}
    if not result.get('success') or prop.get('parcelNumber')!=key or clean(prop.get('s_custom_0044'))!=parcel:return None
    if (clean(prop.get('city')).upper()!=row['city'].upper() or clean(prop.get('state')).upper()!='TN'
        or str(prop.get('postalCode',''))[:5]!=row['zip']):return None
    # Match the parcel and civic number. The seller regularly omits street suffixes.
    def stem(s):
        words=clean(s).upper().split()
        if words and words[-1] in {'ST','AVE','AV','RD','DR','BLVD','LN','CV','CT','CIR','PKWY','PL','TER','WAY','TRL'}:words.pop()
        return ' '.join(words)
    if stem(prop.get('propertyAddress1'))!=stem(row['address']):return None
    newer=prop.get('d_custom_0009')
    price=prop.get('askingPrice') if newer in (None,'') else newer
    try:price=float(price)
    except (ValueError,TypeError):price=None
    return dict(ask=price if positive(price) else None,status=clean(prop.get('currentStatus')),
                available=prop.get('available')=='Y' and clean(prop.get('currentStatus')).upper()=='FOR SALE',
                assessment=prop.get('currentAssessment'),year=prop.get('assessmentYear'),
                use=clean(prop.get('s_custom_0049') or prop.get('propertyClass')),
                checked=utcnow().date().isoformat(),url=PUBLIC+LAND+'viewSummary?parcelNumber='+key)

def memphis(rows):
    robots=robotparser.RobotFileParser(PUBLIC+'/robots.txt');robots.read()
    if not robots.can_fetch(UA,PUBLIC+LAND+'getPublishedPropertyByParcelNumber'):raise ValueError('Catalogue access unavailable')
    def enrich(row):
        try:return row['id'],catalog(row),False
        except (OSError,ValueError):return row['id'],None,True
    with ThreadPoolExecutor(max_workers=3) as pool:
        results=list(pool.map(enrich,rows))
    return {i:r for i,r,_ in results if r},sum(f for _,_,f in results)

DIRECTIONS = dict(NORTH='N', SOUTH='S', EAST='E', WEST='W',
                  NORTHEAST='NE', NORTHWEST='NW', SOUTHEAST='SE', SOUTHWEST='SW')
SUFFIXES = dict(AVENUE='AVE', AV='AVE', STREET='ST', ROAD='RD', DRIVE='DR',
                BOULEVARD='BLVD', COURT='CT', PLACE='PL', LANE='LN', TERRACE='TER',
                CIRCLE='CIR', PARKWAY='PKWY', HIGHWAY='HWY')

def street_key(address):
    civic = clean(address).split(',')[0].upper().replace('.', '').split()
    if len(civic) < 2 or not re.fullmatch(r'\d+[A-Z]?', civic[0]):
        return None
    road = civic[1:]
    road[0] = DIRECTIONS.get(road[0], road[0])
    road[-1] = DIRECTIONS.get(road[-1], road[-1])
    suffix = -2 if len(road) > 1 and road[-1] in DIRECTIONS.values() else -1
    road[suffix] = SUFFIXES.get(road[suffix], road[suffix])
    return tuple(road)

def select_sales(candidates):
    ranked = sorted(candidates, key=lambda x: (not x[0], x[1], x[2]))
    same_count = sum(same for same, *_ in ranked)
    return ranked[:min(5, same_count) if same_count >= 3 else 5]

def evidence_cleveland(rows):
    fields='parcelpin,par_addr_all,parcel_zip,Latitude,Longitude,total_res_liv_area,residentialYearBuilt,last_transfer_date,last_sales_amount,myPlaceLink'
    house="res_bldg_count=1 AND tax_luc_description LIKE '1-FAMILY%'"
    start=(utcnow().date()-timedelta(days=365)).isoformat()
    end=(utcnow().date()+timedelta(days=1)).isoformat()
    subjects,_=records(CLE,house+' AND foreclosure_flag=1',fields)
    sales,edition=records(CLE,house+f" AND last_transfer_date>=DATE '{start}' AND last_transfer_date<DATE '{end}' AND last_sales_amount>=10000 AND (foreclosure_flag=0 OR foreclosure_flag IS NULL)",fields+',grantor,grantee')
    def transfer(r):return tuple(r.get(k) for k in ('grantor','grantee','last_transfer_date','last_sales_amount'))
    repetitions=Counter(transfer(r) for r in sales)
    def usable(r):return all(positive(r.get(k)) for k in ('total_res_liv_area','residentialYearBuilt','Latitude')) and isinstance(r.get('Longitude'),(float,int)) and r['Longitude']<0
    zips=defaultdict(list)
    for r in sales:
        if usable(r) and r['myPlaceLink'] and r['grantor'] and r['grantee'] and r['grantor']!=r['grantee'] and repetitions[transfer(r)]==1:
            zips[clean(r['parcel_zip'])[:5]].append((r,street_key(r['par_addr_all'])))
    evidence={};used={};ids={r['id'] for r in rows}
    for s in subjects:
        key='cle-'+str(s['parcelpin'])
        if key not in ids:continue
        info={}
        if positive(s.get('last_sales_amount')) and s.get('last_transfer_date'):
            info['lastSale']={'amount':s['last_sales_amount'],'date':date_ms(s['last_transfer_date'])}
        if usable(s):
            candidates=[];area=s['total_res_liv_area']
            subject_street=street_key(s['par_addr_all'])
            for r,street in zips[clean(s['parcel_zip'])[:5]]:
                dist=math.hypot((s['Latitude']-r['Latitude'])*69,(s['Longitude']-r['Longitude'])*69*math.cos(math.radians(s['Latitude'])))
                if r['parcelpin']==s['parcelpin'] or dist>.75 or abs(r['residentialYearBuilt']-s['residentialYearBuilt'])>25 or abs(r['total_res_liv_area']/area-1)>.20:continue
                same=bool(subject_street and street==subject_street)
                candidates.append((same,dist+abs(r['total_res_liv_area']/area-1),str(r['parcelpin']),dist,r))
            top=select_sales(candidates)
            if top:
                comps=[];rates=[]
                for same,_,pid,dist,r in top:
                    comps.append([pid,round(dist,2),same]);rates.append(r['last_sales_amount']/r['total_res_liv_area'])
                    used[pid]=dict(address=clean(r['par_addr_all']),date=date_ms(r['last_transfer_date']),price=r['last_sales_amount'],area=r['total_res_liv_area'],year=r['residentialYearBuilt'],url=r['myPlaceLink'])
                info.update(comps=comps,year=s['residentialYearBuilt'],area=area)
                if len(top)>=3:info['estimate']=round(median(rates)*area/100)*100
        if info:evidence[key]=info
    return dict(rows=evidence,sales=used,edition=edition,checked=utcnow().date().isoformat())

def main():
    data=json.loads(OUT.read_text())
    q={'catalog':{},'oh':{'rows':{},'sales':{}},'issues':[]}
    with ThreadPoolExecutor(max_workers=2) as pool:
        bank=pool.submit(memphis,data['sources']['landbank']['rows'])
        ohio=pool.submit(evidence_cleveland,data['sources']['cleveland']['rows'])
        try:
            q['catalog'],fail=bank.result()
            if fail:q['issues'].append(f'{fail} catalogue requests unavailable')
        except Exception as exc:q['issues'].append('Shelby seller catalogue unavailable: '+str(exc)[:100])
        try:q['oh']=ohio.result()
        except Exception as exc:q['issues'].append('Cleveland sales unavailable: '+str(exc)[:100])
    data['qualification']=q
    tmp=OUT.with_suffix('.tmp');tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n');tmp.replace(OUT)
    print('Matched catalogue parcels',len(q['catalog']),'open with price',sum(1 for r in q['catalog'].values() if r['available'] and r['ask']),
          'Cleveland estimates',sum('estimate' in r for r in q['oh']['rows'].values()),'issues',q['issues'])
if __name__=='__main__':main()

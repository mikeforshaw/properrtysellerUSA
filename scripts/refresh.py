"""Refresh source partitions independently. A failed read never replaces its last good data."""
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from pathlib import Path
from statistics import median
from urllib import parse, request, robotparser, error
import json
import re
import sys
import time
from lxml import html
from marketplace import INDEX, listings

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/data/snapshot.json"
BANK = "https://services2.arcgis.com/saWmpKJIUAjyyNVc/arcgis/rest/services/SCLB/FeatureServer/0"
CLE = "https://services3.arcgis.com/dty2kHktVXHrqO8i/arcgis/rest/services/Parcel_Analytics_(PUBLIC_DRAFT_)/FeatureServer/0"
HUD = "https://services.arcgis.com/VTyQ9soqVukalItT/ArcGIS/rest/services/SF_REO/FeatureServer/0"
NOTICE = "https://www.brockandscott.com/foreclosure-sales/?_sft_foreclosure_state=tn&dir=asc&sort=bookpage"
UA = "PropertySellerUSA/1.0"
def utcnow():
    return datetime.now(timezone.utc)
def date_ms(n):
    return datetime.fromtimestamp(n / 1000, timezone.utc).date().isoformat() if n else None
def read(url):
    for attempt in range(3):
        try:
            with request.urlopen(request.Request(url, headers={"User-Agent": UA}), timeout=55) as resp:
                return resp.read()
        except (OSError, TimeoutError) as exc:
            if attempt == 2 or getattr(exc, "code", 500) not in (429, 500, 502, 503, 504):
                raise
            time.sleep(2 ** attempt)
def api(url, **params):
    data = json.loads(read(url + "?" + parse.urlencode(dict(f="json", **params))))
    if "error" in data:
        raise ValueError(str(data["error"])[:200])
    return data
def records(base, where, fields):
    meta = api(base)
    oid = meta['objectIdField']
    keys = sorted(set(fields.split(',')) | {oid})
    ids = api(base + "/query", where=where, returnIdsOnly="true")["objectIds"] or []
    rows = []
    for i in range(0, len(ids), 150):
        subset = sorted(ids)[i:i + 150]
        data = api(base + "/query", objectIds=",".join(map(str, subset)), outFields=",".join(keys), returnGeometry="false")
        part = [r["attributes"] for r in data["features"]]
        if {r[oid] for r in part} != set(subset):
            raise ValueError("Incomplete parcel batch")
        rows.extend(part)
    return rows, date_ms(meta.get("editingInfo", {}).get("lastEditDate"))
def clean(v):
    return " ".join(str(v or "").split())
def row_link(base, oid, fields):
    return base + "/query?" + parse.urlencode(dict(objectIds=oid, outFields=fields, returnGeometry="false", f="pjson"))
def landbank():
    fields = 'PARCELID,PARID,PAR_ADDR1,PAR_ZIP,LANDUSE'
    rows, edition = records(BANK, "LANDUSE='SINGLE-FAMILY' AND MUNI='MEMPHIS'", fields)
    return [dict(id="sclb-"+clean(r['PARCELID'] or r['PARID'] or r['OBJECTID']), address=clean(r['PAR_ADDR1']), city='Memphis',state='TN',
                 zip=clean(r['PAR_ZIP'])[:5], route='Land bank', url=row_link(BANK,r['OBJECTID'],fields)) for r in rows if clean(r['PAR_ADDR1'])], edition
def flagged():
    fields='parcelpin,par_addr_all,parcel_city,parcel_zip,myPlaceLink,tax_market_total,total_res_liv_area'
    rows, edition=records(CLE,"foreclosure_flag=1 AND res_bldg_count>0 AND tax_luc_description LIKE '1-FAMILY%'",fields)
    return [dict(id='cle-'+clean(r['parcelpin']),address=clean(r['par_addr_all']).split(',')[0],city='Cleveland',state='OH',zip=clean(r['parcel_zip'])[:5],
                 route='Foreclosure flag',assessment=r['tax_market_total'],sqft=r['total_res_liv_area'],url=r['myPlaceLink'] or row_link(CLE,r['OBJECTID'],fields)) for r in rows if clean(r['par_addr_all'])], edition
MARKETS={'MEMPHIS':'TN','BIRMINGHAM':'AL','DALLAS':'TX','FORT WORTH':'TX','CLEVELAND':'OH','TOLEDO':'OH','COLUMBUS':'OH',
         'ST LOUIS':'MO','ST. LOUIS':'MO','SAINT LOUIS':'MO','KANSAS CITY':'MO','INDIANAPOLIS':'IN'}
def federal():
    fields='CASE_NUM,CITY,STATE_CODE,DISPLAY_ZIP_CODE,DATE_ACQUIRED,ADDRESS'
    # Some vintages use fixed-width, space-padded city fields.
    where="STATE_CODE IN (" + ",".join(repr(x) for x in sorted(set(MARKETS.values()))) + ") AND DATE_CLOSED IS NULL AND DATE_RECONCILED IS NULL"
    rows, edition=records(HUD,where,fields)
    result=[]
    for r in rows:
        city,state=clean(r['CITY']).upper(),clean(r['STATE_CODE'])
        if MARKETS.get(city)==state and clean(r['ADDRESS']):
            result.append(dict(id='hud-'+clean(r['CASE_NUM']),address=clean(r['ADDRESS']),city=city.title(),state=state,
                               zip=clean(r['DISPLAY_ZIP_CODE'])[:5],route='HUD REO',acquired=date_ms(r['DATE_ACQUIRED']),url=row_link(HUD,r['OBJECTID'],fields)))
    return result,edition
def investors():
    since=(utcnow().date()-timedelta(days=180)).isoformat()
    where=f"isCorporateOwner=1 AND res_bldg_count>0 AND last_sales_amount>=10000 AND last_transfer_date>=DATE '{since}' AND tax_luc_description LIKE '1-FAMILY%'"
    fields='parcelpin,grantor,grantee,last_transfer_date,last_sales_amount,myPlaceLink,parcel_zip'
    rows, edition=records(CLE,where,fields)
    groups=defaultdict(dict)
    normalize=lambda v: re.sub(r'[^A-Z0-9 ]','',clean(v).upper())
    for r in rows:
        name=normalize(r['grantee'])
        if not re.search(r'\b(LLC|INC|CORP|LP|LTD)\b',name) or re.search(r'\b(BANK|MORTGAGE|LAND BANK|SERVICING)\b',name) or name==normalize(r['grantor']):
            continue
        groups[name][r['parcelpin']]=r
    result=[]
    for name,parcels in groups.items():
        buys=sorted(parcels.values(),key=lambda r:r['last_transfer_date'],reverse=True)
        dates={date_ms(r['last_transfer_date']) for r in buys}
        if len(dates)<2: continue
        result.append(dict(name=name,kind='Recorded buyer',city='Cleveland',state='OH',zips=[clean(z)[:5] for z,_ in Counter(r['parcel_zip'] for r in buys if r['parcel_zip']).most_common()],
                           count=len(buys),dates=len(dates),latest=max(dates),median=median(r['last_sales_amount'] for r in buys),
                           url=buys[0]['myPlaceLink'] or row_link(CLE,buys[0]['OBJECTID'],fields)))
    return sorted(result,key=lambda r:(-r['count'],r['name'])), edition
def parse_notices(page):
    doc=html.fromstring(page)
    for table in doc.xpath('//table'):
        heads=[clean(x.text_content()).lower() for x in table.xpath('.//tr[1]/th')]
        if {'county','case #','address','sale date'}<=set(heads):break
    else: raise ValueError("Trustee table unavailable")
    result=[]
    rows=table.xpath('.//tr[td]')
    for tr in rows:
        cells=[' '.join(' '.join(x.itertext()).split()) for x in tr.xpath('./td')]
        entry=dict(zip(heads,cells))
        if entry.get('county','').lower()!='shelby':continue
        match=re.fullmatch(r'(.+?)\s+(Memphis|Cordova|Bartlett|Arlington|Collierville|Germantown|Millington|Lakeland|Eads),?\s+(?:Tennessee|TN)\s+(\d{5})(?:-\d{4})?',entry['address'],re.I)
        if not match:raise ValueError("Unrecognised Shelby address layout")
        date=datetime.strptime(entry['sale date'].split()[0],'%m/%d/%Y').date().isoformat()
        result.append(dict(id='trustee-'+entry['case #'],address=match[1],city=match[2].title(),state='TN',zip=match[3],route='Trustee notice',auction=date,url=NOTICE))
    next_pages=doc.xpath('//a[contains(concat(" ",normalize-space(@class)," ")," next ") and contains(@class,"page-numbers")]/@href')
    return result,len(rows),clean(doc.text_content()),next_pages[:1]
def notices():
    robots=robotparser.RobotFileParser()
    try: rules=read("https://www.brockandscott.com/robots.txt").decode()
    except error.HTTPError as exc:
        if exc.code!=404:raise
        rules=''
    robots.parse(rules.splitlines())
    result=[];seen=0;total=None;url=NOTICE;visited=set()
    for page_no in range(1,51):
        if url in visited or parse.urlsplit(url).netloc!=parse.urlsplit(NOTICE).netloc:
            raise ValueError('Invalid trustee pagination link')
        visited.add(url)
        if not robots.can_fetch(UA,url):raise ValueError('Publisher restricts automated access')
        chunk,size,body,links=parse_notices(read(url))
        m=re.search(r'Showing\s+\d+\s+of\s+([\d,]+)\s+foreclosure sales',body,re.I)
        if not m:raise ValueError("Cannot verify full trustee result count")
        total=int(m[1].replace(',',''))
        if page_no>1 and body in page_bodies:raise ValueError("Repeated trustee page")
        if page_no==1:page_bodies=set()
        page_bodies.add(body);result.extend(chunk);seen+=size
        if seen==total:return result,None
        if not size or seen>total or not links:break
        url=parse.urljoin(url,links[0])
    raise ValueError("Incomplete trustee pagination")
SOURCES={
    'wholesale':('Cleveland wholesale listings',INDEX,lambda:listings(read,UA)),
    'trustee':('Shelby County trustee notices',NOTICE,notices),
    'landbank':('Shelby County Land Bank',BANK,landbank),
    'cleveland':('Cleveland foreclosure flags',CLE,flagged),
    'hud':('HUD single-family REO',HUD,federal),
    'investors':('Cleveland recorded acquisitions',CLE,investors)}
def refresh(key,old,stamp):
    name,url,get=SOURCES[key]
    part=dict(old.get(key,{}),name=name,url=url,attempt=stamp)
    try:
        rows,edition=get()
        part.update(status='Retrieved',success=stamp,edition=edition,rows=rows,issue=None)
    except Exception as exc:
        part.update(status='Check source',issue=str(exc)[:240])
        if 'rows' not in part:
            part['rows']=json.loads((ROOT/'scripts/notices-index.json').read_text()) if key=='trustee' else []
            if key=='trustee':part['edition']='2026-12-05'
    today=stamp[:10]
    part['rows']=[r for r in part['rows'] if not r.get('auction') or r['auction']>=today]
    print(key,part['status'],len(part['rows']),part.get('issue') or '',flush=True)
    return key,part
def main():
    old=json.loads(OUT.read_text())['sources'] if OUT.exists() else {}
    stamp=utcnow().isoformat(timespec='seconds')
    with ThreadPoolExecutor(max_workers=5) as pool:
        parts=dict(pool.map(lambda key:refresh(key,old,stamp),SOURCES))
    payload={'checked':stamp,'sources':parts,'briefs':json.loads((ROOT/'scripts/buyer-briefs.json').read_text())}
    tmp=OUT.with_suffix('.tmp');tmp.write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':'))+'\n');tmp.replace(OUT)
    return 0 if any(p['status']=='Retrieved' for p in parts.values()) else 1
if __name__=='__main__':sys.exit(main())

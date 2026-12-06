"""Generate the GitHub-readable daily desk and a portable browser edition."""
from pathlib import Path
import json
import html
ROOT=Path(__file__).resolve().parents[1]
PUBLIC=ROOT/'public'

def link(text,url):
    return '['+str(text).replace('[','').replace(']','').replace('|',' ') + '](<'+url.replace('>','%3E')+'>)'

def main():
    raw=(PUBLIC/'data/snapshot.json').read_text()
    d=json.loads(raw)
    doc=(PUBLIC/'index.html').read_text().replace('<link rel="stylesheet" href="styles.css">','<style>'+(PUBLIC/'styles.css').read_text()+'</style>')
    doc=doc.replace('<script src="app.js"></script>','<script id="embedded" type="application/json">'+raw.replace('<','\\u003c')+'</script><script>'+(PUBLIC/'app.js').read_text()+'</script>')
    (ROOT/'PropertySeller-USA.html').write_text(doc)
    lines=['# Daily property search','',f'Last scan {d["checked"][:10]} UTC. Open a source to verify current status. The standalone dashboard includes every record.','',
           '| Source | Status | Records | Last success | Publisher edition |','|---|---|---:|---|---|']
    for s in d['sources'].values():
        lines.append('| '+' | '.join([link(s['name'],s['url']),s['status'],str(len(s['rows'])),str(s.get('success') or 'Unknown')[:10],str(s.get('edition') or 'Unknown')])+' |')
    for key in [key for key in ('wholesale','trustee','landbank','hud','cleveland') if key in d['sources']]:
        s=d['sources'][key];lines.extend(['','## '+s['name'],'','Up to 15 records, with Memphis pilot ZIPs first.','','| Property record | City | ZIP | Advertised sale |','|---|---|---|---|'])
        for p in sorted(s['rows'],key=lambda p:(p['zip'] not in ['38109','38114'],p.get('auction',''),p['address']))[:15]:
            lines.append('| '+' | '.join([link(p['address'],p['url']),p['city'],p['zip'],p.get('auction','—')])+' |')
    lines+=['','## Investor prospects','','Published criteria and repeat corporate purchases. Confirm present interest and funds.','']
    lines += ['- '+link(b['name'],b['url'])+' · '+b['city']+' · '+b['kind'] for b in (d['briefs']+d['sources']['investors']['rows'][:10])]
    (ROOT/'Daily-search.md').write_text('\n'.join(lines)+'\n')
if __name__=='__main__':main()

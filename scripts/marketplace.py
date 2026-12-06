"""Read the public Cleveland index and advertised single-family cash-price listings."""
import json
import re
from urllib import robotparser
from lxml import html

SITE = 'https://www.buyboxcartel.com'
INDEX = SITE + '/wholesale-properties/cleveland-oh'

def parse_listing(raw, url):
    doc = html.fromstring(raw)
    entries = [json.loads(s) for s in doc.xpath('//script[@type="application/ld+json"]/text()')]
    entry = next((x for x in entries if isinstance(x, dict) and x.get('@type') == 'RealEstateListing'), None)
    if entry is None:
        raise ValueError('Missing listing metadata')
    address, offer = entry['address'], entry['offers']
    heading = ' '.join(doc.xpath('//h1//text()')).lower()
    if ('single-family' not in heading or 'fix & flip' not in entry['name'].lower()
            or offer.get('availability','').split('/')[-1] != 'InStock'):
        return None
    if (address.get('addressLocality','').strip().lower() != 'cleveland'
            or address.get('addressRegion') != 'OH' or offer.get('priceCurrency') != 'USD'):
        return None
    def dollars(label):
        nodes = doc.xpath('//p[normalize-space(.)=$label]/following-sibling::p[1]', label=label)
        if nodes:
            match = re.fullmatch(r'(?:About\s+)?\$([\d,]+(?:\.\d{2})?)', nodes[0].text_content().strip(), re.I)
            if match:
                return float(match[1].replace(',', ''))
        return None
    ask = dollars('Asking Price')
    if not ask or ask != float(offer['price']):
        raise ValueError('Inconsistent structured listing price')
    key = url.rsplit('/', 1)[-1]
    summary = ' '.join(doc.xpath('//p/text()'))
    alternative = re.search(r'\bsitting at\s+\$?(\d{1,3}(?:,\d{3})+)\b', summary, re.I)
    second_ask = int(alternative[1].replace(',', '')) if alternative else None
    return dict(otherAsk=second_ask if second_ask and second_ask != ask else None, id='bbc-'+key, address='Cleveland listing #'+key, city='Cleveland', state='OH',
                zip=str(address['postalCode']), route='Wholesale listing', url=url, ask=ask,
                arv=dollars('ARV'), repairs=dollars('Repairs'), propertyType='Single-family')

def listings(read, user_agent):
    robots = robotparser.RobotFileParser()
    robots.parse(read(SITE+'/robots.txt').decode().splitlines())
    def fetch(url):
        if not robots.can_fetch(user_agent, url):
            raise ValueError('Marketplace access restricted')
        return read(url)
    doc = html.fromstring(fetch(INDEX))
    paths = sorted({p for p in doc.xpath('//a/@href') if re.fullmatch(r'/property-Listing/\d+',p)})
    if not paths and '0 live deals' not in ' '.join(doc.itertext()):
        raise ValueError('Marketplace index unavailable')
    rows = []
    for path in paths:
        row = parse_listing(fetch(SITE+path), SITE+path)
        if row: rows.append(row)
    return rows, None

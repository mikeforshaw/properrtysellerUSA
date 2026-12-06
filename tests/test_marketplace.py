import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from marketplace import parse_listing

class Marketplace(unittest.TestCase):
    def listing(self, kind='single-family', availability='InStock', repair='About $65,000'):
        entry={'@type':'RealEstateListing','name':'Fix & Flip in Cleveland',
               'address':{'addressLocality':'Cleveland','addressRegion':'OH','postalCode':'44120'},
               'offers':{'price':'27000','priceCurrency':'USD','availability':'https://schema.org/'+availability}}
        body=f'<script type="application/ld+json">{json.dumps(entry)}</script><h1>A {kind} home</h1>'
        for key,value in [('Asking Price','$27,000'),('ARV','$135,000'),('Repairs',repair)]:
            body+=f'<div><p>{key}</p><p>{value}</p></div>'
        return parse_listing(body+'<p>House sitting at 29,500.</p>','https://example.com/2303')

    def test_numbers_and_unknown_repairs(self):
        row=self.listing()
        self.assertEqual((row['ask'],row['arv'],row['repairs'],row['otherAsk']),(27000,135000,65000,29500))
        self.assertIsNone(self.listing(repair='Unknown')['repairs'])

    def test_ineligible_listings(self):
        self.assertIsNone(self.listing(kind='multi-family'))
        self.assertIsNone(self.listing(availability='SoldOut'))

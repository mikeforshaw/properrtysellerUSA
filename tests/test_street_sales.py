import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from qualify import select_sales, street_key

class StreetSales(unittest.TestCase):
    def test_addresses(self):
        self.assertEqual(street_key('102 E. NORWOOD AVE, MEMPHIS, TN'),
                         street_key('22 East Norwood Avenue'))
        self.assertNotEqual(street_key('102 E NORWOOD AVE'), street_key('6 W NORWOOD AVE'))
        self.assertNotEqual(street_key('102 E NORWOOD AVE'), street_key('4 E NORWOOD ST'))
        self.assertIsNone(street_key(''))

    def test_street_priority_and_fallback(self):
        nearby = [(False, i / 100, str(i)) for i in range(5)]
        street = [(True, 0.5 + i / 100, str(10+i)) for i in range(6)]
        self.assertEqual(select_sales(nearby + street[:3]), street[:3])
        self.assertEqual(select_sales(nearby + street[:2]), street[:2] + nearby[:3])
        self.assertEqual(select_sales(nearby + street), street[:5])

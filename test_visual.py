import unittest, math
from visual import roadmap
class VisualTests(unittest.TestCase):
 def setUp(self):
  self.rows=[{'high':100+8*math.sin(i*.6)+2,'low':100+8*math.sin(i*.6)-2} for i in range(85)]
  self.a={'atr':3,'strength':{'Bearish':2,'Bullish':0},'evidence':[]}
 def test_order(self):
  r=roadmap(self.rows,self.a,100);self.assertEqual(r['bias'],'Bearish');self.assertTrue(all(z['low']>100 for z in r['resistance']));self.assertTrue(all(z['high']<100 for z in r['support']));self.assertEqual(r['bull'],sorted(r['bull']));self.assertEqual(r['bear'],sorted(r['bear'],reverse=True))
 def test_no_data(self):self.assertIsNone(roadmap([],self.a,100));self.assertIsNone(roadmap(self.rows,self.a,float('nan')))
 def test_conflict(self):self.assertEqual(roadmap(self.rows,{'atr':3,'strength':{'Bearish':2,'Bullish':1}},100)['bias'],'Neutral')
 def test_forming_excluded(self):
  r=roadmap(self.rows,self.a,100);self.rows[-1]={'high':99999,'low':.01};self.assertEqual(r,roadmap(self.rows,self.a,100))
 def test_missing_side(self):
  r=roadmap(self.rows,self.a,1);self.assertEqual(r['bear'],[1]);self.assertEqual(r['bias'],'Neutral')

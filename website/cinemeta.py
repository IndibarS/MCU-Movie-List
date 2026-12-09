import re,json,io,requests,concurrent.futures
from pathlib import Path
from PIL import Image
ids='''Iron_Man_2008 0371746
Incredible_Hulk_2008 0800080
Iron_Man_2_2010 1228705
Thor_2011 0800369
Captain_America_The_First_Avenger_2011 0458339
Avengers_2012 0848228
Iron_Man_3_2013 1300854
Thor_The_Dark_World_2013 1981115
Captain_America_The_Winter_Soldier_2014 1843866
Guardians_of_the_Galaxy_2014 2015381
Avengers_Age_of_Ultron_2015 2395427
Ant_Man_2015 0478970
Captain_America_Civil_War_2016 3498820
Doctor_Strange_2016 1211837
Guardians_of_the_Galaxy_Vol2_2017 3896198
Spider_Man_Homecoming_2017 2250912
Thor_Ragnarok_2017 3501632
Black_Panther_2018 1825683
Avengers_Infinity_War_2018 4154756
Ant_Man_and_the_Wasp_2018 5095030
Captain_Marvel_2019 4154664
Avengers_Endgame_2019 4154796
Spider_Man_Far_From_Home_2019 6320628
Black_Widow_2021 3480822
Shang_Chi_2021 9376612
Eternals_2021 9032400
Spider_Man_No_Way_Home_2021 10872600
Doctor_Strange_Multiverse_of_Madness_2022 9419884
Thor_Love_and_Thunder_2022 10648342
Black_Panther_Wakanda_Forever_2022 9114286
Ant_Man_and_the_Wasp_Quantumania_2023 10954600
Guardians_of_the_Galaxy_Vol3_2023 6791350
The_Marvels_2023 10676048
Deadpool_3_2024 6263850
Captain_America_Brave_New_World_2025 14513804
Thunderbolts_2025 20969586
Fantastic_Four_MCU_2025 10676052
Spider_Man_Brand_New_Day_2026 22084616
Avengers_Doomsday_2026 21357150
Avengers_Secret_Wars_2027 21357152
XMen_Origins_Wolverine_2009 0458525
XMen_2000 0120903
X2_2003 0290334
XMen_The_Last_Stand_2006 0376994
XMen_First_Class_2011 1270798
XMen_Days_of_Future_Past_2014 1877832
The_Wolverine_2013 1430132
XMen_Apocalypse_2016 3385516
XMen_Dark_Phoenix_2019 6565702
Logan_2017 3315342
Deadpool_2016 1431045
Deadpool_2_2018 5463162
Fantastic_Four_2005 0120667
Fantastic_Four_Rise_2007 0486576
Fantastic_Four_2015 1502712
Venom_2018 1270797
Venom_Let_There_Be_Carnage_2021 7097896
Venom_The_Last_Dance_2024 16366836
Morbius_2022 5108870
Spider_Man_2002 0145487
Spider_Man_2_2004 0316654
Spider_Man_3_2007 0413300
Amazing_Spider_Man_2012 0948470
Amazing_Spider_Man_2_2014 1872181
Guardians_Holiday_Special_2022 13623136
Werewolf_by_Night_2022 15318872'''
out=Path('dist/posters');out.mkdir(exist_ok=True)
entries=dict(re.findall(r'^  (\w+)\["(.+)"\]',Path('dist/list.md').read_text(),re.M))
from difflib import SequenceMatcher
def norm(s):return re.sub('[^a-z0-9]','',s.lower()).removeprefix('the')
def go(line):
 k,ident=line.split(); ident='tt'+ident
 if (out/(k+'.webp')).exists() or k not in entries:return k,None
 try:
  r=requests.get('https://v3-cinemeta.strem.io/meta/movie/'+ident+'.json',timeout=6); a=r.json()['meta']; s=re.sub(r' \(\d{4}[^)]*\)$','',entries[k]);year=re.search(r' \((\d{4})',entries[k])[1]
  if SequenceMatcher(None,norm(a['name']),norm(s)).ratio()<.73 or (a.get('year') and year not in str(a.get('year'))):return k,None
  r=requests.get(a['poster'],timeout=6); im=Image.open(io.BytesIO(r.content)).convert('RGB')
  if im.width<80 or im.height<80:return k,None
  im.thumbnail((310,465));im.save(out/(k+'.webp'),quality=82)
  cols=im.resize((60,80)).quantize(colors=14).convert('RGB').getcolors(5000)
  def f(c):
   n,(r,g,b)=c;return n*((max(r,g,b)-min(r,g,b))/max(1,max(r,g,b)))**1.4*max(0,1-abs((r+g+b)/3-130)/140)
  _,rgb=max(cols,key=f);rgb=tuple(round(v*.79+255*.21) for v in rgb)
  return k,{'image':'posters/'+k+'.webp','accent':'#%02x%02x%02x'%rgb,'source':a['poster'],'credit':'Cinemeta poster'}
 except Exception:return k,None
with concurrent.futures.ThreadPoolExecutor(max_workers=14) as pool:
 result={k:v for k,v in pool.map(go,ids.splitlines()) if v}
Path('dist/cinemeta.json').write_text(json.dumps(result));print(len(result))

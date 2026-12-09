import re,json,io,requests,concurrent.futures
from urllib.parse import quote,urljoin
from pathlib import Path
from bs4 import BeautifulSoup
from PIL import Image
base='https://en.wikipedia.org/wiki/'
src=Path('dist/list.md').read_text()
entries=re.findall(r'^  (\w+)\["(.+)"\]',src,re.M)
override={'Iron_Man_2008':'Iron Man (2008 film)','Thor_2011':'Thor (film)','Avengers_2012':'The Avengers (2012 film)','Ant_Man_2015':'Ant-Man (film)','Doctor_Strange_2016':'Doctor Strange (2016 film)','Black_Panther_2018':'Black Panther (film)','Captain_Marvel_2019':'Captain Marvel (film)','Black_Widow_2021':'Black Widow (2021 film)','Shang_Chi_2021':'Shang-Chi and the Legend of the Ten Rings','Eternals_2021':'Eternals (film)','Thunderbolts_2025':'Thunderbolts*','XMen_2000':'X-Men (film)','X2_2003':'X2 (film)','Fantastic_Four_2005':'Fantastic Four (2005 film)','Fantastic_Four_2015':'Fantastic Four (2015 film)','Spider_Man_2002':'Spider-Man (2002 film)','Amazing_Spider_Man_2012':'The Amazing Spider-Man (film)','Logan_2017':'Logan (film)','Deadpool_2016':'Deadpool (film)','Venom_2018':'Venom (2018 film)','Morbius_2022':'Morbius (film)','Loki_2021':'Loki (TV series)','Loki_Season_2_2023':'Loki season 2','What_If_2021':'What If...? (TV series)','What_If_Season_2_2023':'What If...? season 2','Daredevil_2015':'Daredevil (TV series)','Punisher_2017':'The Punisher (TV series)','Hawkeye_2021':'Hawkeye (miniseries)','Moon_Knight_2022':'Moon Knight (miniseries)','Ms_Marvel_2022':'Ms. Marvel (miniseries)','Echo_2024':'Echo (miniseries)','Werewolf_by_Night_2022':'Werewolf by Night (TV special)','She_Hulk_2022':'She-Hulk: Attorney at Law','Secret_Invasion_2023':'Secret Invasion (miniseries)'}
out=Path('dist/posters');out.mkdir(exist_ok=True)
headers={'User-Agent':'MCU Connection Atlas/1.0 personal movie reference'}
def go(row):
 k,label=row;t=re.sub(r' \(\d{4}[^)]*\)$','',label)
 if (out/(k+'.webp')).exists():return k,None
 for p in dict.fromkeys([override.get(k,t),t+' (film)']):
  try:
   page=requests.get(base+quote(p.replace(' ','_')),headers=headers,timeout=5)
   html=BeautifulSoup(page.content,'html.parser'); img=html.select_one('table.infobox img')
   if not img or 'may refer to' in (html.select_one('meta[property="og:description"]') or {}).get('content',''):continue
   srcset=img.get('srcset','').split()
   u=urljoin(page.url,srcset[0] if srcset else img['src']).split('?')[0];
   if not any(h in u for h in ['upload.wikimedia.org','thumb.wikimedia.org']) or any(x in u.lower() for x in ['.svg','question','flag_of','ambox','wikimedia-logo']):continue
   resp=requests.get(u,headers=headers,timeout=5); im=Image.open(io.BytesIO(resp.content)).convert('RGB')
   if im.width<80 or im.height<72:continue
   im.thumbnail((310,465));im.save(out/(k+'.webp'),quality=81)
   colors=im.resize((60,80)).quantize(colors=14).convert('RGB').getcolors(5000)
   def score(c):
    n,(r,g,b)=c;sat=(max(r,g,b)-min(r,g,b))/max(1,max(r,g,b));avg=(r+g+b)/3
    return n * sat**1.4 * max(0, 1-abs(avg-130)/140)
   _,rgb=max(colors,key=score); rgb=tuple(round(v*.79+255*.21) for v in rgb)
   return k,{'image':'posters/'+k+'.webp','accent':'#%02x%02x%02x'%rgb,'source':page.url}
  except Exception:continue
 return k,None
with concurrent.futures.ThreadPoolExecutor(max_workers=14) as pool:
 result={}
 for k,v in pool.map(go,entries):
  if v:result[k]=v
  print(k,bool(v),flush=True)
Path('dist/fallback.json').write_text(json.dumps(result,indent=2))
print(len(result),'/',len(entries))

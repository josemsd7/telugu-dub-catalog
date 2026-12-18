"""Extract dated public release records. Never use a site's article or scrape date."""
import sys, re, json
from datetime import date, datetime, timedelta
from html import unescape
from urllib.parse import urljoin, urlsplit

services = ['Netflix','Prime Video','JioHotstar','ZEE5','Aha','SonyLIV','Sun NXT','ETV Win',
            'Manorama Max','Saina Play','Hoichoi','Lionsgate Play','Apple TV','MX Player','Amazon MX Player']
key = lambda s: re.sub('[^a-z0-9]', '', s.lower())
platforms = {key(x): x for x in services}
platforms.update(amazonprimevideo='Prime Video', amazonprime='Prime Video', hotstar='JioHotstar', ahavideo='Aha')
native = 'Tamil|Hindi|Malayalam|Kannada|Bengali|Marathi|Odia|Punjabi'
kind, url, day = sys.argv[1:]
today = date.fromisoformat(day)
html = sys.stdin.read()
rows, weeks = [], []

def text(s):
    return ' '.join(unescape(re.sub('<[^>]+>', ' ', s)).split())

def field(s, name):
    match = re.search(r'<(?:span|h3)\b[^>]*class=["\']'+name+r'["\'][^>]*>(.*?)</(?:span|h3)>', s, re.S|re.I)
    return text(match[1]) if match else ''

def asdate(value):
    for fmt in ('%Y-%m-%d','%d %b %Y','%d %B %Y'):
        try: return datetime.strptime(value,fmt).date()
        except ValueError: pass

def link(s):
    m = re.search(r'\bhref=["\']([^"\']+)["\']',s)
    if not m: return None
    absolute = urljoin(url,unescape(m[1]))
    a,b = urlsplit(absolute),urlsplit(url)
    if a.scheme=='https' and a.netloc==b.netloc and a.path!='/' and not a.query:
        return absolute.split('#')[0]

def add(title, dt, platform, genre, lang, page, cast=''):
    if not dt or dt>today or dt<today-timedelta(days=365): return
    if not page or not title or len(title)>150 or re.search(r'\?|\b(tentative|expected|rumou?red|subtitles?|trailer|theatrical|re-?release)\b',title,re.I): return
    service=platforms.get(key(platform))
    if not service: return
    rows.append(dict(title=title, ottReleaseDate=dt.isoformat(), platforms=[service], genreText=genre,
                     languageText=lang, castText=cast, sourceUrl=page, tentative=False, movieYearHint=None))

def hits():
    # Match the structured release to the visible title, type, platform, date and audio tag.
    records={}
    for block in re.findall(r'<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',html,re.S|re.I):
        try: data=json.loads(block)
        except ValueError: continue
        for group in data if isinstance(data,list) else [data]:
            if not isinstance(group,dict) or group.get('@type')!='ItemList' or 'telugu ott releases' not in group.get('name','').lower(): continue
            for item in group.get('itemListElement',[]):
                obj=item.get('item',{})
                if obj.get('inLanguage')=='te': records[obj.get('url')]=obj
    for card in re.findall(r'<article\b[^>]*class="card"[^>]*>(.*?)</article>',html,re.S):
        if not re.search(r'class="status-badge now"[^>]*>\s*Streaming now\s*<',card,re.I): continue
        title=field(card,'card-title')
        slug=re.search(r'href="(?:https://otthits.com/|(?:\.\./)*|/)(title/[\w-]+/)"',card)
        if not slug: continue
        page='https://otthits.com/'+slug[1]
        obj=records.get(page,{})
        if not title or obj.get('name')!=title: continue
        tags=[text(x) for x in re.findall(r'<span class="tag">(.*?)</span>',card,re.S)]
        if len(tags)!=2 or tags[0]!={'TVSeries':'Series','Movie':'Movie'}.get(obj.get('@type')): continue
        lang={'Telugu':'Direct Telugu','Telugu Dubbed':'Telugu Dubbed'}.get(tags[1])
        dt=asdate(obj.get('datePublished',''))
        network=re.search(r'data-platform="([^"]+)"',card)
        if not lang or not dt or not network: continue
        if field(card,'meta')!=f"{network[1]} · {dt.strftime('%b')} {dt.day}": continue
        cast=', '.join(p['name'] for p in obj.get('actor') or [] if isinstance(p,dict) and isinstance(p.get('name'),str))
        add(title,dt,network[1],tags[0],lang,page,cast)
    for path in re.findall(r'href="(week/\d{4}-\d{2}-\d{2}/)"',html):
        dt=asdate(path.split('/')[1])
        if dt and today-timedelta(days=42)<=dt<today and path not in weeks: weeks.append(path)

def cinebuds():
    if not re.search(r'<title>Telugu Movies OTT Release Dates',html,re.I): return
    for block in re.findall(r'<li class="hx-row">(.*?)</li>',html,re.S):
        if field(block,'hx-when hx-when--now')!='Streaming now': continue
        # The source-language column alone does not prove a Telugu dub.
        if field(block,'hx-lang')!='Telugu': continue
        md=field(block,'screen-reader-text').rstrip(',')
        dt=next((d for y in (today.year,today.year-1) if (d:=asdate(md.partition(' ')[2]+' '+str(y))) and
                 today-timedelta(days=21)<=d<=today and d.strftime('%A')==md.split()[0]),None)
        add(field(block,'hx-row__title'),dt,field(block,r'cb-badge cb-badge--[\w-]+'),'Movie','Direct Telugu',link(block))
    # Only take rows explicitly labelled Telugu from the full mixed-language archive.
    for table in re.findall(r'<table\b[^>]*id="tablepress-1"[^>]*>(.*?)</table>',html,re.S):
        if [text(x) for x in re.findall(r'<th\b[^>]*>(.*?)</th>',table,re.S)]!=['Movie','Digital Streaming Rights','Digital Streaming Date']: continue
        for tr in re.findall(r'<tr\b[^>]*>(.*?)</tr>',table,re.S):
            td=[text(x) for x in re.findall(r'<td\b[^>]*>(.*?)</td>',tr,re.S)]
            if len(td)==3 and td[0].lower().endswith('(telugu)'):
                add(td[0][:-8].strip(),asdate(td[2]),td[1],'Movie','Telugu',url)

def cards():
    for attr,content in re.findall(r'<a\b([^>]*)>(.*?)</a>',html,re.S|re.I):
        page=link(attr)
        if not page: continue
        label=text(content)
        if kind=='tollywooddesk':
            if not re.search(r'/ott/telugu-dubbed/[\w-]+/?$',page): continue
            # "On listing" and "reported streaming by" are observations, not premieres.
            m=re.fullmatch(r'(\d{1,2} \w{3} 20\d\d) (.+?) ('+native+r') film · Telugu on ([\w ]+) (?:Reported date|Streaming)',label,re.I)
            if m:
                title=re.sub(r'[\u0c00-\u0c7f].*','',m[2]).strip()
                add(title,asdate(m[1]),m[4],'Movie',m[3]+' to Telugu',page)
        elif kind=='svteluguott':
            m=re.fullmatch(r'(.{1,120}?)\s*\(('+native+r') (?:blockbuster )?film\s*-\s*Telugu\s*Dub\)\s*(.+?) - (\d{1,2} \w{3} 20\d\d)',label,re.I)
            if m and 'TMDB' not in label:
                add(m[1].strip(),asdate(m[4]),m[3],'Movie',m[2]+' to Telugu',page)
        elif kind=='svteluguott-series':
            m=re.search(r'(.{1,100}?)\s*\((Telugu|'+native+r') Series( - Telugu\s*Dub)?\)\s*(\d{1,2} \w{3} 20\d\d)\s*(?:👍👎)?$',label,re.I)
            if m and 'Out Now' in label and label.count(m[4])>=2 and (m[2]=='Telugu' or m[3]):
                title=m[1].split('.')[-1].strip()
                if title and len(title)<70 and 'View Details' not in title:
                    add(title,asdate(m[4]),label.split(' Out Now')[0],'Series','Direct Telugu' if m[2]=='Telugu' else m[2]+' to Telugu',page)

if kind=='otthits': hits()
elif kind=='cinebuds': cinebuds()
else: cards()
print(json.dumps(dict(rows=rows,weeks=weeks[:4])))

# índice de empresas por nome: uma folha por começo de palavra. python3 -I indice.py sel.parquet <saida> <versao do Overture>
import sys,re,unicodedata,gzip,json,os,collections,duckdb,time,shutil
from multiprocessing import Pool
MAXN=5000; GENER=12000
TR=str.maketrans({'ß':'ss','ł':'l','ø':'o','æ':'ae','đ':'d','ı':'i','œ':'oe','ð':'d','þ':'th'})
SEP=re.compile(r'[^\w]|_')
def dobra(t):
    return ''.join(ch for ch in unicodedata.normalize('NFD',t.lower().translate(TR)) if not '\u0300'<=ch<='\u036f')
RX=[(re.compile(a),b) for a,b in (('ph','f'),('ae','a'),('oe','o'),('ue','u'),('ck|qu','k'),('[cq]','k'),('y','i'),('z','s'),('[wb]','v'),('h',''),('m(?=[pvf])','n'),(r'(.)\1+',r'\1'))]
MEMO={}
def som(w):   # igual a Empresas.som em js/empresas.js
    r=MEMO.get(w)
    if r is None:
        r=w
        for a,b in RX: r=a.sub(b,r)
        MEMO[w]=r
    return r
FORMAS=set(som(x) for x in 'sa sl slu sau sas sarl srl srls spa gmbh ag kg bv nv bvba ltd limited plc lda as aps ab oy ka doo sro kft eurl snc inc co company cia mbh ohg ev sp zoo de del la el los las le les the der die das und and et y e of do da dos das di du des van von'.split())
def palavras(n):
    ws=[w for w in SEP.sub(' ',dobra(n)).split() if w]; out=[];run=''
    for w in ws:
        if len(w)==1: run+=w; continue
        if run and len(run)<=2: out.append(run+w)
        elif run: out.append(run)
        run='';out.append(w)
    if len(run)>1: out.append(run)
    r=[]
    for w in out:
        s=som(w)
        if len(s)>1 and s not in FORMAS and not (s.isdigit() and len(s)<3) and s not in r: r.append(s)
    return r
def bloco(rows): return [palavras(r) for r in rows]
def grava(a):
    p,linhas=a; b=gzip.compress('\n'.join(linhas).encode(),9,mtime=0)
    os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'wb').write(b); return len(b)
KN={'b2b_transportation_and_storage_service':'t','storage_facility':'t','travel_and_transportation':'t','manufacturer':'f','industrial_facility_or_service':'f','b2b_industrial_and_machine_service':'f','automotive_service':'o','vehicle_service':'o'}
if __name__=='__main__':
    src,out,ver=sys.argv[1:4]; c=duckdb.connect(); t=time.time()
    rows=c.sql(f"select n,coalesce(st,''),coalesce(p,''),coalesce(l,''),lower(coalesce(cc,'')),x,y,k,c,src from '{src}' order by c desc,n").fetchall()
    ps=Pool(4); B=20000
    T=[w for r in ps.imap(bloco,([x[0] for x in rows[i:i+B]] for i in range(0,len(rows),B))) for w in r]
    print('lidas',len(rows),round(time.time()-t)); 
    # repetidos: mesmo nome (letras juntas) na mesma quadrícula de ~400 m
    vis=set();fica=[]
    for i,(r,w) in enumerate(zip(rows,T)):
        if not w: continue
        k=''.join(w[:2]);gx=int(r[5]*200);gy=int(r[6]*270)
        if any((k,gx+a,gy+b) in vis for a in(-1,0,1) for b in(-1,0,1)): continue
        vis.add((k,gx,gy));fica.append(i)
    df=collections.Counter(w for i in fica for w in T[i]); ger={w:n for w,n in df.items() if n>GENER}
    print('ficam',len(fica),'comuns',len(ger),sorted(ger.items(),key=lambda z:-z[1])[:60])
    por=collections.defaultdict(list)
    lim=lambda s:re.sub(r'\s+',' ',s).strip()
    for i in fica:
        w=[x for x in T[i] if x not in ger] or [min(T[i],key=lambda x:ger[x])]
        for x in w: por[x].append(i)
    def linha(i):
        r=rows[i];return '\t'.join((lim(r[0]),lim(r[1])[:60],lim(r[2])[:10],lim(r[3])[:40].title() if r[3].isupper() else lim(r[3])[:40],r[4],f'{r[5]:.5f}',f'{r[6]:.5f}',KN.get(r[7],'')))
    folhas={}
    def parte(ws,n):   # ws = palavras com o mesmo começo de n letras
        ids=set(i for w in ws for i in por[w])
        if len(ids)<=MAXN or n>=9: return [(ws[0][:n],ids)]
        g=collections.defaultdict(list)
        for w in ws: g[w[:n+1] if len(w)>n else w+'$'].append(w)
        o=[]
        for k,v in g.items():
            if k.endswith('$'): o.append((k,set(por[v[0]])))
            else: o+=parte(v,n+1)
        return o
    g=collections.defaultdict(list)
    for w in por: g[w[:2]].append(w)
    F=[f for k in g for f in parte(g[k],2)]
    # junta não: cada folha é um ficheiro; as grandes de uma palavra só partem por país
    G=[];paises={}
    for k,ids in F:
        if len(ids)>MAXN*1.6:
            q=collections.defaultdict(set)
            for i in ids:q[rows[i][4] or 'xx'].add(i)
            paises[k]=sorted(q);G+=[(k+'.'+a,b) for a,b in q.items()]
        else:G.append((k,ids))
    shutil.rmtree(out,ignore_errors=True)
    nome=lambda k:'-'.join(f'{ord(ch):x}' if not re.match(r'[a-z0-9$.]',ch) else ch for ch in k).replace('$','_') if re.search(r'[^a-z0-9$.]',k) else k.replace('$','_')
    tam=ps.map(grava,[(f'{out}/n/{nome(k)}.gz',[linha(i) for i in sorted(ids,key=lambda i:(rows[i][0].lower(),i))]) for k,ids in G],chunksize=50)
    voc=sorted(((w,n) for w,n in df.items() if n>=3 and len(w)>=5 and not w.isdigit()),key=lambda z:(z[0]))
    vb=gzip.compress('\n'.join(f'{w} {n}' for w,n in voc).encode(),9,mtime=0);open(f'{out}/palavras.gz','wb').write(vb);print('palavras',len(voc),len(vb)//1000,'KB')
    idx={'v':ver,'n':len(fica),'comuns':ger,'folhas':sorted(k for k,_ in F),'paises':paises}
    s=json.dumps(idx,ensure_ascii=False,separators=(',',':')).encode(); open(f'{out}/index.json.gz','wb').write(gzip.compress(s,9,mtime=0))
    print('folhas',len(G),'MB',sum(tam)/1e6,'maior',max(tam)//1000,'media KB',sum(tam)/len(tam)/1e3,'indice KB',os.path.getsize(f'{out}/index.json.gz')//1000,'por pais',list(paises)[:30],round(time.time()-t))

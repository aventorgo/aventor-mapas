import pyarrow as pa, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, pyarrow.parquet as pq, os, time, sys
s3=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ['HTTPS_PROXY'])
D=ds.dataset('overturemaps-us-west-2/release/2026-12-16.0/theme=places/type=place/',filesystem=s3,format='parquet')
x=ds.field('bbox','xmin');y=ds.field('bbox','ymin')
F=(x>-11)&(x<30)&(y>35.5)&(y<62)
t=time.time()
S=D.scanner(filter=F,columns={'n':ds.field('names','primary'),'a':ds.field('addresses'),'b':ds.field('brand','names','primary'),'c':ds.field('confidence'),'k':ds.field('basic_category'),'tx':ds.field('taxonomy','primary'),'h':ds.field('taxonomy','hierarchy'),'s':ds.field('operating_status'),'src':ds.field('sources'),'x':x,'y':y},batch_size=65536)
w=None;n=0
for b in S.to_batches():
  if not b.num_rows: continue
  a=pc.list_element(pc.if_else(pc.greater(pc.list_value_length(b['a']),0),b['a'],pa.scalar([{}],b['a'].type)),0)
  g=lambda f:pc.struct_field(a,f)
  sr=pc.struct_field(pc.list_element(b['src'],0),'dataset')
  T=pa.table({'n':b['n'],'st':g('freeform'),'l':g('locality'),'p':g('postcode'),'cc':g('country'),'b':b['b'],'c':pc.cast(b['c'],pa.float32()),'k':b['k'],'tx':b['tx'],'h':pc.binary_join(b['h'],'/'),'s':b['s'],'src':sr,'x':b['x'],'y':b['y']})
  if w is None: w=pq.ParquetWriter('eu.parquet',T.schema,compression='zstd')
  w.write_table(T); n+=b.num_rows
  if time.time()-t>20: print(n,flush=True); t=time.time()
w.close();print('fim',n)

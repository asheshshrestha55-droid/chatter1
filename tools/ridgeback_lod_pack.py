import base64,json,struct
data=json.load(open('ridgeback_lod.json'));result={}
for name,v in data.items():
    verts={};pos=[];norm=[];index=[]
    for i in range(0,len(v['p']),3):
        p=tuple(round(x*10000) for x in v['p'][i:i+3])
        n=tuple(max(-127,min(127,round(x*127))) for x in v['n'][i:i+3])
        t=p+n
        if t not in verts:
            verts[t]=len(verts);pos.extend(p);norm.extend(n)
        index.append(verts[t])
    if not index:continue
    enc=lambda x:base64.b64encode(x).decode()
    result[name]={'p':enc(struct.pack('<'+'h'*len(pos),*pos)), 'n':enc(struct.pack('<'+'b'*len(norm),*norm)), 'i':enc(struct.pack('<'+'H'*len(index),*index))}
    print(name,len(verts),len(index)//3)
open('ridgeback_lod_packed.json','w').write(json.dumps(result,separators=(',',':')))

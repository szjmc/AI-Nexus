import json, re, math
from models import Chunk, Job, Log, Vector, Version
from repository import add, visible

def embed(text):
    # Transparent character histogram, not a learned semantic embedding.
    counts = [0]*128
    for char in text.lower():
        counts[ord(char)%128] += 1
    norm = math.sqrt(sum(x*x for x in counts)) or 1
    return [x/norm for x in counts]

def parse(db, job_id):
    job = db.get(Job, job_id)
    if job.status != "queued":
        return
    body = db.get(Version,job.version_id).body
    parts = [p.strip() for p in re.split(r"[。！？\n]",body) if p.strip()]
    if parts:
        parent = add(db, Chunk, version_id=job.version_id,body=body)
        for part in parts:
            child = add(db, Chunk, version_id=job.version_id,parent_id=parent,body=part)
            add(db, Vector,chunk_id=child,embedding=json.dumps(embed(part)))
    job.status = "ready" if parts else "error"
    add(db,Log,job_id=job.id,event=job.status)

def search(db, user, q, k=3):
    vector = embed(q)
    rows = visible(db,user).join(Vector).add_columns(Vector.embedding).all()
    words, dense = {}, {}
    for c, data in rows:
        overlap = len(set(q.lower()) & set(c.body.lower()))
        if overlap:
            words[c.id] = overlap
            dense[c.id] = sum(a*b for a,b in zip(vector,json.loads(data)))
    scores = {}
    for channel in [words,dense]:
        for rank,cid in enumerate(sorted(channel,key=channel.get,reverse=True),1):
            scores[cid] = scores.get(cid,0)+1/(60+rank)
    # Exact phrase reranker, then reciprocal rank fusion.
    hits = sorted([c for c,_ in rows if c.id in scores],
                  key=lambda c: (q in c.body,scores[c.id],-c.id),reverse=True)
    return [{"id":c.id,"text":c.body,"rrf":scores[c.id]} for c in hits[:k]]


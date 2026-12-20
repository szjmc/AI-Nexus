import logging, os, time, json
from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, BackgroundTasks, UploadFile, Query
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel, Field, ConfigDict
from typing import Literal
from auth import session, access
from repository import *
from retrieval import search
from worker import consume

logging.basicConfig(level=logging.INFO)

@asynccontextmanager
async def startup(app):
    Base.metadata.create_all(engine)
    with Session.begin() as db:
        seed(db)
    yield

app = FastAPI(title="Nexus Evidence Lab", lifespan=startup)
app.add_middleware(CORSMiddleware, allow_origins=[os.getenv("STUDIO_ORIGIN","http://127.0.0.1:3100")],
                   allow_methods=["GET","POST"], allow_headers=["Authorization","Content-Type"])

@app.middleware("http")
async def measure(request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    logging.info("%s %s %.2f ms",request.url.path,response.status_code,(time.perf_counter()-start)*1000)
    return response

@app.exception_handler(IntegrityError)
async def conflict(req, exc):
    return JSONResponse({"detail":"CONFLICT"},409)

class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

class LibraryName(Payload):
    name: str = Field(min_length=1,max_length=80)

class Question(Payload):
    question: str = Field(min_length=1,max_length=150)
    k: int = Field(default=3,ge=1,le=10)

class Vote(Payload):
    rating: Literal[-1,1]

class Permit(Payload):
    user_id: int = Field(gt=0)

class Switch(Payload):
    enabled: bool

class Answer(BaseModel):
    message: int
    answer: str
    sources: list[int]

class Hit(BaseModel):
    id: int
    text: str
    rrf: float

Db = Depends(session)
all_roles = access(1,2,3,4)
authors = access(1,2)
review = access(1,4)

@app.get("/health")
def health() -> dict[str,bool]:
    with Session() as db:
        return {"ready": bool(db.query(Tenant).first())}

@app.post("/libraries")
def library(body:LibraryName,user=access(1),db=Db) -> dict[str,int]:
    record(db,user,"library.create")
    return {"library":add(db,Library,name=body.name,tenant_id=tenant(db,user))}

@app.get("/libraries")
def libraries(user=all_roles,db=Db) -> dict[int,str]:
    return {x.id:x.name for x in db.query(Library).filter_by(tenant_id=tenant(db,user))}

def enqueue(db,user,document_id,text,tasks):
    vid = add(db,Version,document_id=document_id,body=text)
    jid = add(db,Job,version_id=vid,status="queued")
    record(db,user,f"version.{vid}")
    db.commit()
    tasks.add_task(consume,jid)
    return {"document":document_id,"job":jid}

def decode(file):
    data=file.file.read(65537)
    if len(data)>65536:
        raise HTTPException(413,"TOO_LARGE")
    try:
        return data.decode("utf8")
    except UnicodeDecodeError:
        raise HTTPException(422,"UTF8_ONLY")

@app.post("/libraries/{library_id}/documents")
def upload(library_id:int,file:UploadFile,tasks:BackgroundTasks,user=authors,db=Db) -> dict[str,int]:
    require(db.query(Library).filter_by(id=library_id,tenant_id=tenant(db,user)).first())
    doc=add(db,Document,library_id=library_id,title=(file.filename or "untitled")[:150])
    return enqueue(db,user,doc,decode(file),tasks)

@app.post("/documents/{document_id}/versions")
def replace(document_id:int,file:UploadFile,tasks:BackgroundTasks,user=authors,db=Db) -> dict[str,int]:
    require(allowed(db,user).filter(Document.id==document_id).first())
    return enqueue(db,user,document_id,decode(file),tasks)

@app.get("/jobs/{job_id}")
def job(job_id:int,user=all_roles,db=Db) -> dict[str,str]:
    item=require(db.get(Job,job_id))
    require(allowed(db,user).filter(Document.id==db.get(Version,item.version_id).document_id).first())
    return {"status":item.status}

@app.get("/chunks")
def chunks(document_id:int,user=all_roles,db=Db) -> dict[int,str]:
    return {c.id:c.body for c in visible(db,user).filter(Version.document_id==document_id)}

@app.post("/chunks/{chunk_id}")
def toggle(chunk_id:int,body:Switch,user=authors,db=Db) -> dict[str,bool]:
    c=require(db.get(Chunk,chunk_id))
    require(c.parent_id)
    require(allowed(db,user).filter(Document.id==db.get(Version,c.version_id).document_id).first())
    c.enabled=int(body.enabled)
    record(db,user,f"chunk.{chunk_id}.{c.enabled}")
    return {"enabled":body.enabled}

@app.post("/documents/{document_id}/grants")
def grant(document_id:int,body:Permit,user=access(1),db=Db) -> dict[str,int]:
    doc=require(allowed(db,user).filter(Document.id==document_id).first())
    target=require(db.get(User,body.user_id))
    require(tenant(db,user)==tenant(db,target))
    doc.restricted=1
    record(db,user,f"grant.{doc.id}.{target.id}")
    return {"grant":add(db,Grant,document_id=doc.id,user_id=target.id)}

@app.post("/search")
def retrieve(body:Question,user=all_roles,db=Db) -> list[Hit]:
    return search(db,user,body.question,body.k)

@app.post("/ask")
def ask(body:Question,user=all_roles,db=Db) -> Answer:
    hits=search(db,user,body.question,body.k)
    answer=hits[0]["text"] if hits else "没有可用证据"
    chat=add(db,Chat,user_id=user.id)
    mid=add(db,Message,chat_id=chat,question=body.question,answer=answer)
    for h in hits[:1]:
        add(db,Citation,message_id=mid,chunk_id=h["id"])
    record(db,user,f"ask.{mid}")
    return Answer(message=mid,answer=answer,sources=[h["id"] for h in hits[:1]])

@app.get("/messages/{message_id}/sources")
def cite(message_id:int,user=all_roles,db=Db) -> dict[int,str]:
    require(db.query(Message).join(Chat).filter(Chat.user_id==user.id,Message.id==message_id).first())
    ids=db.query(Citation.chunk_id).filter_by(message_id=message_id)
    return {c.id:c.body for c in visible(db,user).filter(Chunk.id.in_(ids))}

@app.post("/messages/{message_id}/feedback")
def feedback(message_id:int,body:Vote,user=all_roles,db=Db) -> dict[str,int]:
    require(db.query(Message).join(Chat).filter(Chat.user_id==user.id,Message.id==message_id).first())
    return {"feedback":add(db,Feedback,message_id=message_id,rating=body.rating)}

@app.post("/evaluate")
def evaluate(dataset_id:int=1,user=review,db=Db) -> dict[str,list[int]]:
    require(db.query(Dataset).filter_by(tenant_id=tenant(db,user),id=dataset_id).first())
    run=add(db,Run,dataset_id=dataset_id,user_id=user.id)
    ranks=[]
    for case in db.query(Case).filter_by(dataset_id=dataset_id):
        ids=[h["id"] for h in search(db,user,case.question)]
        rank=ids.index(case.expected)+1 if case.expected in ids else 0
        add(db,Result,run_id=run,case_id=case.id,rank=rank)
        ranks.append(rank)
    return {"ranks":ranks}

@app.get("/audit")
def monitor(limit:int=Query(10,ge=1,le=100),user=review,db=Db) -> list[str]:
    logs=db.query(Audit).join(User).join(Department).filter(Department.tenant_id==tenant(db,user))
    return [a.action for a in logs.order_by(Audit.id.desc()).limit(limit)]

@app.get("/stream",response_class=StreamingResponse,responses={200:{"content":{"text/event-stream":{}}}})
def stream(q:str=Query(min_length=1,max_length=150),user=all_roles,db=Db):
    hits=search(db,user,q)
    return StreamingResponse(iter(["data: "+json.dumps(h,ensure_ascii=False)+"\n\n" for h in hits]+["data: [DONE]\n\n"]),media_type="text/event-stream")


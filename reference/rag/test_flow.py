import os
import tempfile
from pathlib import Path
sandbox=tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"]="sqlite:///"+str(Path(sandbox.name)/"test.db")
for i in range(1,6):
    os.environ[f"KEY_{i}"]=f"test-{i}"
from main import app
from fastapi.testclient import TestClient
import pytest

@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    from models import engine
    engine.dispose()

def auth(i):
    return {"Authorization":f"Bearer test-{i}"}

def test_flow(client):
    c=client
    c.headers.update(auth(1))
    assert c.get("/health").json()["ready"]
    lib=c.post("/libraries",json={"name":"采购"}).json()["library"]
    assert c.get("/libraries").json()[str(lib)]=="采购"
    assert c.post("/libraries",json={"name":"采购"}).status_code==409
    c.headers.update(auth(2))
    data=c.post(f"/libraries/{lib}/documents",files={"file":("a.txt","采购需双签。预算限额")}).json()
    doc=data["document"]
    assert c.get("/jobs/"+str(data["job"])).json()["status"]=="ready"
    assert len(c.get("/chunks",params={"document_id":doc}).json())==2
    c.headers.update(auth(3))
    q={"question":"采购"}
    cid=c.post("/search",json=q).json()[0]["id"]
    answer=c.post("/ask",json=q).json()
    assert answer["answer"]=="采购需双签"
    url=f"/messages/{answer['message']}"
    assert c.get(url+"/sources").json()[str(cid)]==answer["answer"]
    assert c.post(url+"/feedback",json={"rating":1}).is_success
    assert "[DONE]" in c.get("/stream",params={"q":"采购"}).text
    assert c.get(url+"/sources",headers=auth(2)).status_code==404
    assert c.post("/chunks/"+str(cid),json={"enabled":False},headers=auth(2)).is_success
    assert c.get(url+"/sources").json()=={}
    assert not c.post("/ask",json=q).json()["sources"]
    c.headers.update(auth(1))
    assert c.post(f"/documents/{doc}/versions",files={"file":("b.txt","采购需三签")}).is_success
    assert c.post("/ask",json=q).json()["answer"]=="采购需三签"
    assert c.post("/documents/2/grants",json={"user_id":5}).status_code==404
    assert c.post("/documents/2/grants",json={"user_id":2}).is_success
    assert c.get("/audit").json()
    assert c.post("/evaluate").json()["ranks"]==[1,1]
    c.headers.clear()

@pytest.mark.parametrize("user,query,expected",[(3,"薪酬",None),(5,"差旅","60天"),(3,"差旅","30天"),(1,"薪酬","财务"),(3,"XYZ",None)])
def test_search(client,user,query,expected):
    answer=client.post("/ask",json={"question":query},headers=auth(user)).json()
    assert expected in answer["answer"] if expected else not answer["sources"]

@pytest.mark.parametrize("user,path,status",[(3,"/libraries",403),(3,"/evaluate",403),(2,"/evaluate",403),(5,"/evaluate",403),(9,"/ask",401)])
def test_access(client,user,path,status):
    assert client.post(path,headers=auth(user),json={"name":"X","question":"X"}).status_code==status

@pytest.mark.parametrize("query",[""," ",None,"X"*151])
def test_invalid(client,query):
    assert client.post("/ask",json={"question":query},headers=auth(1)).status_code==422

def test_error(client):
    data=client.post("/libraries/1/documents",files={"file":("bad.txt","。")},headers=auth(2)).json()
    assert client.get(f"/jobs/{data['job']}",headers=auth(2)).json()["status"]=="error"



@pytest.mark.parametrize("path",["/ask","/search","/libraries","/evaluate","/audit","/jobs/1","/chunks?document_id=1","/messages/1/sources","/stream?q=x"])
def test_missing_identity(client,path):
    method = "POST" if path in ("/ask","/search","/evaluate") else "GET"
    with TestClient(app) as isolated:
        assert isolated.request(method,path).status_code==403

@pytest.mark.parametrize("payload,status",[(b"x"*65537,413),(b"\xff",422)],ids=["oversize","encoding"])
def test_rejected_upload(client,payload,status):
    assert client.post("/libraries/1/documents",headers=auth(2),files={"file":("invalid",payload)}).status_code==status

def test_wrong_scope(client):
    assert client.get("/jobs/1",headers=auth(5)).status_code==404
    assert client.get("/chunks?document_id=1",headers=auth(5)).json()=={}
    assert client.post("/libraries/1/documents",headers=auth(5),files={"file":("a","a")}).status_code==403
    assert client.post("/documents/3/versions",headers=auth(1),files={"file":("a","a")}).status_code==404
    assert client.post("/chunks/7",headers=auth(2),json={"enabled":False}).status_code==404

def test_header_and_sse(client):
    r=client.get("/stream?q=XYZ",headers=auth(3))
    assert r.headers["content-type"].startswith("text/event-stream")
    assert r.text=="data: [DONE]\n\n"

@pytest.mark.parametrize("k",[0,11,-1,1.5])
def test_bad_limits(client,k):
    assert client.post("/search",headers=auth(1),json={"question":"差旅","k":k}).status_code==422

def test_rollback(client):
    from models import Document, Session
    with Session() as db:
        before=db.query(Document).count()
    assert client.post("/libraries/1/documents",headers=auth(1),files={"file":("invalid",b"\xff")}).status_code==422
    with Session() as db:
        assert db.query(Document).count()==before


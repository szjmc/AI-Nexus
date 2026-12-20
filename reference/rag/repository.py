from models import *
from fastapi import HTTPException
from datetime import datetime, timezone

def add(db, model, **fields):
    row = model(**fields)
    db.add(row)
    db.flush()
    return row.id

def record(db, user, action):
    add(db, Audit, user_id=user.id, action=action, created_at=datetime.now(timezone.utc).isoformat())

def tenant(db, user):
    return db.get(Department, user.department_id).tenant_id

def allowed(db, user):
    q = db.query(Document).join(Library).filter(Library.tenant_id == tenant(db, user))
    if user.role_id != 1:
        q = q.filter((Document.restricted == 0) | Document.id.in_(
            db.query(Grant.document_id).filter_by(user_id=user.id)))
    return q

def visible(db, user):
    # Only the latest version may enter retrieval. Never fall back to stale evidence.
    from sqlalchemy import func
    latest = db.query(func.max(Version.id)).group_by(Version.document_id)
    return db.query(Chunk).join(Version).filter(
        Version.document_id.in_(allowed(db,user).with_entities(Document.id)),
        Version.id.in_(latest), Chunk.parent_id.isnot(None), Chunk.enabled == 1)

def require(row):
    if not row:
        raise HTTPException(404, "NOT_VISIBLE")
    return row

def seed(db):
    if db.query(Tenant).first():
        return
    for i, name in enumerate(["admin", "editor", "reader", "auditor"],1):
        add(db, Role,  name=name)
    for i in [1,2]:
        add(db, Tenant,  name=f"组织{i}")
        add(db, Department,  tenant_id=i, name="支持")
        add(db, Library,  tenant_id=i, name="制度")
    for i in range(1,6):
        add(db, User,  department_id=2 if i==5 else 1, role_id=3 if i==5 else i, name=f"学员{i}")
    from retrieval import parse
    for i, title, body in [(1,"差旅","差旅报销期限为30天。发票需要原件"),(1,"薪酬","薪酬复核由财务负责"),(2,"隔离","差旅报销期限为60天")]:
        doc = add(db,Document,library_id=i,title=title,restricted=int(title=="薪酬"))
        version = add(db,Version,document_id=doc,body=body)
        parse(db,add(db,Job,version_id=version,status="queued"))
    dataset = add(db,Dataset,tenant_id=1,name="差旅金标")
    for chunk in db.query(Chunk).filter(Chunk.version_id==1,Chunk.parent_id.isnot(None)):
        add(db,Case,dataset_id=dataset,question=chunk.body[:2],expected=chunk.id)



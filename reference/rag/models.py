from sqlalchemy import Column, Integer, String, ForeignKey, UniqueConstraint, CheckConstraint, Text, create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
import os

Base = declarative_base()
engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///./lesson.db"))
Session = sessionmaker(engine)

if engine.dialect.name == "sqlite":
    @event.listens_for(engine, "connect")
    def foreign_keys(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")

def key():
    return Column(Integer, primary_key=True)

def ref(table):
    return Column(Integer, ForeignKey(table + ".id"), nullable=False, index=True)

def label():
    return Column(String(160), nullable=False)

class Tenant(Base):
    __tablename__ = "tenants"
    id, name = key(), label()

class Department(Base):
    __tablename__ = "departments"
    id, tenant_id, name = key(), ref("tenants"), label()

class Role(Base):
    __tablename__ = "roles"
    id, name = key(), Column(String(32), unique=True, nullable=False)

class User(Base):
    __tablename__ = "users"
    id, department_id, role_id, name = key(), ref("departments"), ref("roles"), label()

class Library(Base):
    __tablename__ = "libraries"
    id, tenant_id, name = key(), ref("tenants"), label()
    __table_args__ = (UniqueConstraint("tenant_id", "name"),)

class Document(Base):
    __tablename__ = "documents"
    id, library_id, title = key(), ref("libraries"), label()
    restricted = Column(Integer, nullable=False, default=0)

class Grant(Base):
    __tablename__ = "grants"
    id, document_id, user_id = key(), ref("documents"), ref("users")
    __table_args__ = (UniqueConstraint("document_id", "user_id"),)

class Version(Base):
    __tablename__ = "versions"
    id, document_id, body = key(), ref("documents"), Column(Text, nullable=False)

class Job(Base):
    __tablename__ = "jobs"
    id, version_id, status = key(), ref("versions"), label()
    __table_args__ = (CheckConstraint("status IN ('queued','ready','error')"),)

class Log(Base):
    __tablename__ = "job_logs"
    id, job_id, event = key(), ref("jobs"), label()

class Chunk(Base):
    __tablename__ = "chunks"
    id, version_id, body = key(), ref("versions"), Column(Text, nullable=False)
    parent_id = Column(Integer, ForeignKey("chunks.id"))
    enabled = Column(Integer, default=1, nullable=False)

class Vector(Base):
    __tablename__ = "vectors"
    id, chunk_id, embedding = key(), ref("chunks"), Column(Text, nullable=False)

class Chat(Base):
    __tablename__ = "chats"
    id, user_id = key(), ref("users")

class Message(Base):
    __tablename__ = "messages"
    id, chat_id, question, answer = key(), ref("chats"), label(), Column(Text, nullable=False)

class Citation(Base):
    __tablename__ = "citations"
    id, message_id, chunk_id = key(), ref("messages"), ref("chunks")

class Feedback(Base):
    __tablename__ = "feedback"
    id, message_id, rating = key(), ref("messages"), Column(Integer, nullable=False)
    __table_args__ = (CheckConstraint("rating IN (-1,1)"),)

class Dataset(Base):
    __tablename__ = "datasets"
    id, tenant_id, name = key(), ref("tenants"), label()

class Case(Base):
    __tablename__ = "cases"
    id, dataset_id, question, expected = key(), ref("datasets"), label(), ref("chunks")

class Run(Base):
    __tablename__ = "runs"
    id, dataset_id, user_id = key(), ref("datasets"), ref("users")

class Result(Base):
    __tablename__ = "results"
    id, run_id, case_id, rank = key(), ref("runs"), ref("cases"), Column(Integer, nullable=False)

class Audit(Base):
    __tablename__ = "audits"
    id, user_id, action = key(), ref("users"), label()
    created_at = Column(String(40), nullable=False, index=True)


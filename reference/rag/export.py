from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
from sqlalchemy.schema import CreateTable, CreateIndex
from sqlalchemy.dialects.postgresql import dialect
from main import app, Base

root=Path(__file__).resolve().parent
dest=root.parent.parent/"public"/"studio"
dest.mkdir(exist_ok=True,parents=True)
ddl={}
for t in Base.metadata.sorted_tables:
    statements=[CreateTable(t)]+[CreateIndex(i) for i in sorted(t.indexes,key=lambda i:i.name)]
    ddl[t.name]={"sql":"\n".join(str(s.compile(dialect=dialect())).strip()+";" for s in statements),
                 "refs":sorted(f.column.table.name for f in t.foreign_keys)}
sql="BEGIN;\n"+"\n".join(t["sql"] for t in ddl.values())+"\nCOMMIT;\n"
paths="benchmark.py README.md main.py auth.py repository.py models.py retrieval.py worker.py requirements.txt test_flow.py Dockerfile compose.yaml .env.example .dockerignore ci.yml".split()
files={name:(root/name).read_text(encoding="utf-8-sig") for name in paths}
files["001.sql"]=sql
files["openapi.json"]=json.dumps(app.openapi(),ensure_ascii=False,indent=2)
files[".github/workflows/ci.yml"]=files.pop("ci.yml")
with ZipFile(dest/"rag.zip","w",compression=ZIP_DEFLATED) as z:
    for name,body in files.items():
        z.writestr(name,body)
(dest/"rag.json").write_text(json.dumps(dict(files=files,tables=ddl),ensure_ascii=False),encoding="utf8")



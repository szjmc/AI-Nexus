# 证据问答实验室
仅用于本地合成数据。Python 3.10，空目录解压。请清除外部 DATABASE_URL，禁止连接已有业务库。首次启动自动建表并写入两租户样本。
## Windows PowerShell
```
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m pytest -q
$env:KEY_1 = [guid]::NewGuid().ToString()
$env:KEY_1
python -m uvicorn main:app --host 127.0.0.1 --port 8100
```
打开 http://127.0.0.1:8100/docs，Authorize 填写刚生成的值。KEY_1 到 KEY_5 对应管理员、编辑、读者、审计、外租户读者，需各自生成不同值。未设置即关闭该身份。站内本地联调仅指向 127.0.0.1:8100，前端来源不同请配置 STUDIO_ORIGIN。
## 流程
GET /libraries 找到制度库。上传 UTF-8 文本，轮询 /jobs/{job_id}。用 /ask 查询差旅，再凭 message 查 sources。切换读者查询薪酬，应拒答。管理员为用户 3 授权文档 2 后重测。/evaluate 使用初始版本标注，替换文档后旧标注失效，须重新标注。
## PostgreSQL 16 集成
复制 .env.example 为 .env，填入各自独立的随机十六进制密钥和密码。docker compose up --build。仅 API 端口对宿主回环开放。首次启动 create_all，与 001.sql 同源，空库手动迁移与自动建表二选一。执行 docker compose exec db pg_dump -U postgres -Fc -f /tmp/lesson.dump postgres，复制到独立实例，用 pg_restore --no-owner -d 新库 恢复，核对引用与任务再切换连接。不要删除卷。
## 适用边界
开发使用 SQLite，测试用临时库。单进程 BackgroundTasks 中断后停服执行 python worker.py 回收 queued。日志含路径、状态与耗时。字符直方图与词面交集经 RRF、短语重排后摘录首条证据。未接生成模型、外部队列、RLS 或向量扩展。服务层负责租户过滤。生产前需独立迁移角色、收紧数据库权限、替换静态密钥、加入任务抢占和审计脱敏。
## 基线测量
启动服务后，在具有同一 KEY_1 的终端执行 python benchmark.py。脚本串行读取本机检索接口 50 次，包含 HTTP 与数据库耗时。此值不能推断并发容量或生成延迟。

from models import Session, Job
from retrieval import parse

def consume(job_id):
    with Session.begin() as db:
        parse(db,job_id)

if __name__ == "__main__":
    with Session() as db:
        for job in db.query(Job).filter_by(status="queued"):
            consume(job.id)


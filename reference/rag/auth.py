from fastapi import Depends, HTTPException
from fastapi.security import HTTPBearer
from models import Session, User
from secrets import compare_digest
import os

def session():
    with Session.begin() as db:
        yield db

def access(*roles):
    def authorize(token=Depends(HTTPBearer()), db=Depends(session)):
        for uid in range(1,6):
            secret = os.getenv(f"KEY_{uid}")
            if secret and compare_digest(secret.encode(),token.credentials.encode()):
                user = db.get(User,uid)
                if user.role_id in roles:
                    return user
                raise HTTPException(403,"ROLE_DENIED")
        raise HTTPException(401,"INVALID_KEY")
    return Depends(authorize)


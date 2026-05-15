"""
LabAuth backend pytest suite.
Covers: health, auth (seed/login/register), submissions (create/list/detail/ACL/file-type).
"""
import os
import io
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    # Fallback to read frontend/.env
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break

PILOT_REQUESTOR = ("requestor@labauth.dev", "LabAuth2026!")
PILOT_APPROVER  = ("approver@labauth.dev",  "LabAuth2026!")

FIXTURES = {
    "clean":   "/app/test_fixtures/clean_compliant.pdf",
    "blocked": "/app/test_fixtures/blocked_quote_requirement.pdf",
    "rfp":     "/app/test_fixtures/large_rfp.pdf",
}


# ─── Fixtures ─────────────────────────────────────────────────────────────────
@pytest.fixture(scope="session")
def session():
    s = requests.Session()
    return s


def _login(session, email, password):
    r = session.post(f"{BASE_URL}/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, f"login failed: {r.status_code} {r.text}"
    return r.json()["data"]["token"]


@pytest.fixture(scope="session")
def requestor_token(session):
    # Ensure seeded
    session.post(f"{BASE_URL}/api/auth/seed")
    return _login(session, *PILOT_REQUESTOR)


@pytest.fixture(scope="session")
def approver_token(session):
    session.post(f"{BASE_URL}/api/auth/seed")
    return _login(session, *PILOT_APPROVER)


# ─── Health ───────────────────────────────────────────────────────────────────
class TestHealth:
    def test_health(self, session):
        r = session.get(f"{BASE_URL}/api/health")
        assert r.status_code == 200
        body = r.json()
        assert body.get("status") == "ok"


# ─── Auth: seed/login/register ────────────────────────────────────────────────
class TestAuth:
    def test_seed_idempotent(self, session):
        r1 = session.post(f"{BASE_URL}/api/auth/seed")
        assert r1.status_code == 200
        r2 = session.post(f"{BASE_URL}/api/auth/seed")
        assert r2.status_code == 200
        # second call must say already seeded
        msg = r2.json().get("data", {}).get("message", "")
        assert "already" in msg.lower() or "seeded" in msg.lower()

    def test_login_valid_requestor(self, session):
        r = session.post(f"{BASE_URL}/api/auth/login",
                         json={"email": PILOT_REQUESTOR[0], "password": PILOT_REQUESTOR[1]})
        assert r.status_code == 200
        body = r.json()
        assert body["success"] is True
        data = body["data"]
        assert isinstance(data["token"], str) and len(data["token"]) > 10
        assert data["user"]["email"] == PILOT_REQUESTOR[0]
        assert data["user"]["role"] == "REQUESTOR"

    def test_login_invalid_password(self, session):
        r = session.post(f"{BASE_URL}/api/auth/login",
                         json={"email": PILOT_REQUESTOR[0], "password": "WrongPass1!"})
        assert r.status_code == 401
        assert "invalid credentials" in r.json().get("error", "").lower()

    def test_register_new_user(self, session):
        email = f"TEST_user_{uuid.uuid4().hex[:8]}@labauth.test"
        r = session.post(f"{BASE_URL}/api/auth/register",
                         json={"email": email, "password": "SuperSafe123"})
        assert r.status_code == 201, r.text
        data = r.json()["data"]
        assert data["user"]["email"] == email
        assert data["user"]["role"] == "REQUESTOR"
        assert isinstance(data["token"], str) and len(data["token"]) > 10

    def test_register_duplicate(self, session):
        email = f"TEST_dup_{uuid.uuid4().hex[:8]}@labauth.test"
        r1 = session.post(f"{BASE_URL}/api/auth/register",
                          json={"email": email, "password": "SuperSafe123"})
        assert r1.status_code == 201
        r2 = session.post(f"{BASE_URL}/api/auth/register",
                          json={"email": email, "password": "SuperSafe123"})
        assert r2.status_code == 409
        assert "exists" in r2.json().get("error", "").lower()

    def test_register_short_password(self, session):
        email = f"TEST_short_{uuid.uuid4().hex[:8]}@labauth.test"
        r = session.post(f"{BASE_URL}/api/auth/register",
                         json={"email": email, "password": "abc"})
        assert r.status_code == 400

    def test_register_bad_email(self, session):
        r = session.post(f"{BASE_URL}/api/auth/register",
                         json={"email": "not-an-email", "password": "SuperSafe123"})
        assert r.status_code == 400


# ─── Submissions ──────────────────────────────────────────────────────────────
def _upload(session, token, pdf_path, itar=False, in_budget=True):
    with open(pdf_path, "rb") as f:
        files = {"file": (os.path.basename(pdf_path), f, "application/pdf")}
        data = {
            "itar_ear_flagged":   "true" if itar else "false",
            "in_original_budget": "true" if in_budget else "false",
        }
        return session.post(
            f"{BASE_URL}/api/submissions",
            headers={"Authorization": f"Bearer {token}"},
            files=files,
            data=data,
        )


class TestSubmissions:
    def test_no_auth_returns_401(self, session):
        with open(FIXTURES["clean"], "rb") as f:
            r = session.post(
                f"{BASE_URL}/api/submissions",
                files={"file": ("c.pdf", f, "application/pdf")},
                data={"itar_ear_flagged": "false", "in_original_budget": "true"},
            )
        assert r.status_code == 401

    def test_clean_pdf_warn_capital(self, session, requestor_token):
        r = _upload(session, requestor_token, FIXTURES["clean"], itar=False, in_budget=True)
        assert r.status_code == 201, r.text
        d = r.json()["data"]
        cr = d["compliance_result"]
        ed = d["extracted_data"]
        assert cr["overall_status"] == "WARN", f"expected WARN got {cr['overall_status']}, flags={cr.get('flags')}"
        assert ed.get("total_amount") == 18500
        # capital_equipment flag should be present
        flag_codes = [f.get("code") or f.get("rule") or f.get("id") for f in cr.get("flags", [])]
        assert any("capital" in str(c).lower() for c in flag_codes), f"capital flag missing: {flag_codes}"

    def test_blocked_quote_pdf(self, session, requestor_token):
        r = _upload(session, requestor_token, FIXTURES["blocked"], itar=False, in_budget=True)
        assert r.status_code == 201, r.text
        cr = r.json()["data"]["compliance_result"]
        assert cr["overall_status"] == "BLOCKED"
        flag_codes = [f.get("code") or f.get("rule") or f.get("id") for f in cr.get("flags", [])]
        assert any("quote" in str(c).lower() for c in flag_codes), f"quote flag missing: {flag_codes}"

    def test_large_rfp_pdf(self, session, requestor_token):
        r = _upload(session, requestor_token, FIXTURES["rfp"], itar=False, in_budget=True)
        assert r.status_code == 201, r.text
        cr = r.json()["data"]["compliance_result"]
        assert cr["overall_status"] == "BLOCKED"
        flag_codes = [f.get("code") or f.get("rule") or f.get("id") for f in cr.get("flags", [])]
        assert any("rfp" in str(c).lower() or "formal" in str(c).lower() for c in flag_codes), \
            f"rfp flag missing: {flag_codes}"

    def test_itar_self_attestation(self, session, requestor_token):
        r = _upload(session, requestor_token, FIXTURES["clean"], itar=True, in_budget=True)
        assert r.status_code == 201, r.text
        cr = r.json()["data"]["compliance_result"]
        assert cr["overall_status"] == "COMPLIANCE_REVIEW", f"got {cr['overall_status']}"
        flag_codes = [f.get("code") or f.get("rule") or f.get("id") for f in cr.get("flags", [])]
        assert any("export" in str(c).lower() or "itar" in str(c).lower() for c in flag_codes), \
            f"export_control flag missing: {flag_codes}"

    def test_non_pdf_rejected(self, session, requestor_token):
        r = session.post(
            f"{BASE_URL}/api/submissions",
            headers={"Authorization": f"Bearer {requestor_token}"},
            files={"file": ("note.txt", io.BytesIO(b"plain text"), "text/plain")},
            data={"itar_ear_flagged": "false", "in_original_budget": "true"},
        )
        assert r.status_code == 400
        assert "pdf" in r.json().get("error", "").lower()

    def test_list_returns_own(self, session, requestor_token):
        r = session.get(f"{BASE_URL}/api/submissions",
                        headers={"Authorization": f"Bearer {requestor_token}"})
        assert r.status_code == 200
        body = r.json()
        assert body["success"] is True
        assert isinstance(body["data"], list)
        assert len(body["data"]) >= 1
        for item in body["data"]:
            assert "id" in item
            assert "status" in item

    def test_detail_owner_access(self, session, requestor_token):
        up = _upload(session, requestor_token, FIXTURES["clean"], itar=False, in_budget=True)
        sub_id = up.json()["data"]["id"]
        r = session.get(f"{BASE_URL}/api/submissions/{sub_id}",
                        headers={"Authorization": f"Bearer {requestor_token}"})
        assert r.status_code == 200
        d = r.json()["data"]
        assert d["id"] == sub_id
        assert d["extracted_data"] is not None
        assert d["compliance_result"] is not None

    def test_cross_user_acl(self, session, requestor_token, approver_token):
        # Create user B (another requestor) and they make a submission
        email_b = f"TEST_userB_{uuid.uuid4().hex[:8]}@labauth.test"
        reg = session.post(f"{BASE_URL}/api/auth/register",
                           json={"email": email_b, "password": "SuperSafe123"})
        assert reg.status_code == 201
        token_b = reg.json()["data"]["token"]

        # User B uploads
        up = _upload(session, token_b, FIXTURES["clean"], itar=False, in_budget=True)
        sub_id = up.json()["data"]["id"]

        # Original pilot requestor (A) tries to read B's submission -> 403
        r_a = session.get(f"{BASE_URL}/api/submissions/{sub_id}",
                          headers={"Authorization": f"Bearer {requestor_token}"})
        assert r_a.status_code == 403

        # Approver can read it -> 200
        r_app = session.get(f"{BASE_URL}/api/submissions/{sub_id}",
                            headers={"Authorization": f"Bearer {approver_token}"})
        assert r_app.status_code == 200

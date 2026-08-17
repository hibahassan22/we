import admin from "firebase-admin";

const memorySessions = new Map();

function expiresMs(data) {
  const exp = data?.expiresAt;
  if (!exp) return 0;
  if (typeof exp.toMillis === "function") return exp.toMillis();
  return Number(exp);
}

export function sessionExpired(data) {
  if (!data) return true;
  const ms = expiresMs(data);
  return !Number.isFinite(ms) || ms <= Date.now();
}

export class AccountSessionConflict extends Error {
  constructor(active) {
    super("ACCOUNT_SESSION_ACTIVE");
    this.code = "ACCOUNT_SESSION_ACTIVE";
    this.active = active;
  }
}

export function createAccountSessionStore({ db, useFirestore }) {
  if (useFirestore && db) {
    return {
      async claim(accountId, payload) {
        const ref = db.collection("platformAccountSessions").doc(String(accountId));
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          const existing = snap.exists ? snap.data() : null;
          if (existing && !sessionExpired(existing)) {
            const sameSale = String(existing.saleId) === String(payload.saleId);
            const sameSession = String(existing.sessionKey) === String(payload.sessionKey);
            if (!sameSale && !sameSession) {
              throw new AccountSessionConflict(existing);
            }
          }
          tx.set(ref, {
            accountId: String(accountId),
            saleId: String(payload.saleId),
            saleName: payload.saleName ?? "",
            email: payload.email ?? "",
            sessionKey: String(payload.sessionKey),
            expiresAt: admin.firestore.Timestamp.fromMillis(payload.expiresAt),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        });
      },
      async release(accountId, sessionKey) {
        const ref = db.collection("platformAccountSessions").doc(String(accountId));
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists) return;
          if (String(snap.data().sessionKey) !== String(sessionKey)) return;
          tx.delete(ref);
        });
      },
      async get(accountId) {
        const snap = await db.collection("platformAccountSessions").doc(String(accountId)).get();
        return snap.exists ? snap.data() : null;
      },
      async touch(accountId, expiresAt) {
        await db.collection("platformAccountSessions").doc(String(accountId)).set(
          {
            expiresAt: admin.firestore.Timestamp.fromMillis(expiresAt),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      },
      async delete(accountId) {
        await db.collection("platformAccountSessions").doc(String(accountId)).delete().catch(() => {});
      },
    };
  }

  return {
    async claim(accountId, payload) {
      const key = String(accountId);
      const existing = memorySessions.get(key);
      if (existing && !sessionExpired(existing)) {
        const sameSale = String(existing.saleId) === String(payload.saleId);
        const sameSession = String(existing.sessionKey) === String(payload.sessionKey);
        if (!sameSale && !sameSession) {
          throw new AccountSessionConflict(existing);
        }
      }
      memorySessions.set(key, {
        accountId: key,
        saleId: String(payload.saleId),
        saleName: payload.saleName ?? "",
        email: payload.email ?? "",
        sessionKey: String(payload.sessionKey),
        expiresAt: payload.expiresAt,
      });
    },
    async release(accountId, sessionKey) {
      const key = String(accountId);
      const existing = memorySessions.get(key);
      if (existing && String(existing.sessionKey) === String(sessionKey)) {
        memorySessions.delete(key);
      }
    },
    async get(accountId) {
      return memorySessions.get(String(accountId)) ?? null;
    },
    async touch(accountId, expiresAt) {
      const key = String(accountId);
      const existing = memorySessions.get(key);
      if (existing) {
        memorySessions.set(key, { ...existing, expiresAt });
      }
    },
    async delete(accountId) {
      memorySessions.delete(String(accountId));
    },
  };
}

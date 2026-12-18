/// <reference types="vite/client" />
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const issuer = "https://anchor-test.invalid";
const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubEnv("ANCHOR_NATIVE_PASSWORD_AUTH", "true");
	vi.stubEnv("ANCHOR_AUTH_ISSUER", issuer);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

async function setup() {
	const t = convexTest(schema, modules);
	rateLimiter.register(t);
	const account = (id: string) =>
		t.run(async (ctx) => {
			const now = Date.now();
			const _id = await ctx.db.insert("accounts", {
				id,
				issuer,
				email: `${id}@example.test`,
				name: id,
				status: "active",
				isAdmin: false,
				profileImage: null,
				passwordHash: "hash",
				apiTokenHash: null,
				oidcSubject: null,
				totpSecretEnc: null,
				totpPendingSecretEnc: null,
				totpEnabledAt: null,
				totpLastStep: null,
				totpLastUsedAt: null,
				twoFactorFailedAttempts: 0,
				twoFactorLockedUntil: null,
				sessionsRevokedAt: null,
				createdAt: now,
				updatedAt: now,
			});
			const sessionId = await ctx.db.insert("sessions", {
				issuer,
				userId: id,
				expiresAt: now + 60 * 60_000,
			});
			return { _id, sessionId, claims: { issuer, subject: id, sessionId } };
		});
	const attempts = async (email: string, count: number) => {
		const types = [];
		for (let index = 0; index < count; index++)
			types.push((await t.mutation(internal.sessions.attempt, { email })).type);
		return types;
	};
	return { t, account, attempts };
}

const allowed = (count: number) => Array(count).fill("attempt");

test("a known account gets 12 password attempts a minute, refilled one every 5 s", async () => {
	const { t, account, attempts } = await setup();
	const { claims } = await account("reader");
	await account("other");

	expect(await attempts("reader@example.test", 11)).toEqual(allowed(11));
	// Password change counts against the same bucket as login.
	expect(
		(await t.mutation(internal.sessions.accountPasswordAttempt, claims)).type,
	).toBe("attempt");
	expect(await attempts("reader@example.test", 1)).toEqual(["rate-limit"]);
	expect(
		(await t.mutation(internal.sessions.accountPasswordAttempt, claims)).type,
	).toBe("rate-limit");

	// Other accounts and unknown emails keep their own buckets.
	expect(await attempts("other@example.test", 12)).toEqual(allowed(12));
	expect(await attempts("nobody@example.test", 1)).toEqual(["attempt"]);

	vi.advanceTimersByTime(4_900);
	expect(await attempts("reader@example.test", 1)).toEqual(["rate-limit"]);
	vi.advanceTimersByTime(200);
	expect(await attempts("reader@example.test", 2)).toEqual([
		"attempt",
		"rate-limit",
	]);
	vi.advanceTimersByTime(60_000);
	expect(await attempts("reader@example.test", 13)).toEqual([
		...allowed(12),
		"rate-limit",
	]);
});

test("unknown emails and OIDC or passkey starts share 40 attempts a minute", async () => {
	const { attempts } = await setup();
	expect(await attempts("nobody@example.test", 30)).toEqual(allowed(30));
	// OIDC initiate and passkey options call attempt with an empty email.
	expect(await attempts("", 10)).toEqual(allowed(10));
	expect(await attempts("someone-else@example.test", 1)).toEqual([
		"rate-limit",
	]);
	expect(await attempts("", 1)).toEqual(["rate-limit"]);

	vi.advanceTimersByTime(60_000);
	expect(await attempts("", 41)).toEqual([...allowed(40), "rate-limit"]);
});

test("a denied attempt does not use up a token", async () => {
	const { attempts } = await setup();
	expect(await attempts("", 40)).toEqual(allowed(40));
	expect(await attempts("", 100)).toEqual(Array(100).fill("rate-limit"));
	// One token refills every 1.5 s; 100 denials must not have pushed it back.
	vi.advanceTimersByTime(1_400);
	expect(await attempts("", 1)).toEqual(["rate-limit"]);
	vi.advanceTimersByTime(200);
	expect(await attempts("", 2)).toEqual(["attempt", "rate-limit"]);
});

test("disabled native auth answers before any attempt is counted", async () => {
	const { attempts } = await setup();
	vi.stubEnv("ANCHOR_NATIVE_PASSWORD_AUTH", "false");
	expect(await attempts("", 50)).toEqual(Array(50).fill("disabled"));
	vi.stubEnv("ANCHOR_NATIVE_PASSWORD_AUTH", "true");
	expect(await attempts("", 40)).toEqual(allowed(40));
});

test("account deletion clears the account's attempt bucket", async () => {
	const { t, account, attempts } = await setup();
	const { _id } = await account("reader");
	expect(await attempts("reader@example.test", 13)).toEqual([
		...allowed(12),
		"rate-limit",
	]);
	await t.mutation(internal.accountDeletion.purge, {
		issuer,
		userId: "reader",
		accountId: _id,
		phase: "passwordAttempts",
	});
	expect(await attempts("reader@example.test", 12)).toEqual(allowed(12));
});

test("session-wrapped note functions require a live native session", async () => {
	const { t, account } = await setup();
	const { _id, claims } = await account("reader");
	const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
	const session = t.withIdentity({ ...claims, anchorSession: claims.sessionId });

	await expect(t.query(api.notes.get, { id })).rejects.toThrow("UNAUTHENTICATED");
	await expect(
		t.mutation(api.notes.create, { id, title: "Wrapped" }),
	).rejects.toThrow("UNAUTHENTICATED");

	await session.mutation(api.notes.create, { id, title: "Wrapped" });
	expect((await session.query(api.notes.get, { id }))?.title).toBe("Wrapped");
	// The wrapper checks auth before the handler validates its arguments.
	await expect(
		t.query(api.notes.history, { id, limit: -1 }),
	).rejects.toThrow("UNAUTHENTICATED");

	await t.run((ctx) =>
		ctx.db.patch("accounts", _id, { sessionsRevokedAt: Date.now() + 1 }),
	);
	await expect(session.query(api.notes.get, { id })).rejects.toThrow(
		"UNAUTHENTICATED",
	);
});

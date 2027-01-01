// The player's profile (ADR 0068): the record against players or bots by champion, the record with and against each
// other account, the last matches, and signing in to keep it (ADR 0069). Read afresh from the database at each opening;
// the button is there only in a build with accounts.

import { useEffect, useId, useRef, useState } from "react";
import { getChampion } from "@smash/content";
import type { MasteryXp, Opponents, TeamSize } from "@smash/protocol";
import type { Account, Provider, SignInOutcome } from "../account/account.ts";
import { recordsAgainst, total, winRate, type PastMatch, type PastPlayer, type Profile, type Rival, type Tally } from "../account/profile.ts";
import { arenaName } from "../i18n/content.ts";
import { useLang } from "../i18n/locale.ts";
import { t } from "../i18n/t.ts";
import { MasteryRing } from "./Mastery.tsx";
import { Seg, PickFace, sizeLabel } from "./menuParts.tsx";

export function ProfileButton({ onClick }: { onClick(): void }) {
  return (
    <button className="pill icon" aria-label={t("Profile")} title={t("Profile")} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c1-4.5 4.4-7 8-7s7 2.5 8 7" />
      </svg>
    </button>
  );
}

/** `busy`: the player is in a room or searching, and leaving the page to sign in would take them out of it. */
export function ProfilePanel({ account, mastery, name, busy, onClose }: { account: Account; mastery: MasteryXp | null; name: string; busy: boolean; onClose(): void }) {
  const id = useId();
  const close = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [profile, setProfile] = useState<Profile | "loading" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [vs, setVs] = useState<Opponents>("players");

  useEffect(() => {
    let gone = false;
    setProfile("loading");
    account.profile().then(
      (p) => {
        if (gone) return;
        setProfile(p);
        // Opens on what there is: a player who has only met bots does not start on an empty page.
        if (p.champions.length > 0 && recordsAgainst(p, "players").length === 0) setVs("bots");
      },
      () => !gone && setProfile("failed"),
    );
    return () => {
      gone = true;
    };
  }, [account, attempt]);

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus();
    };
  }, []);

  return (
    <div className="screen" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel how profile" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`}>
        <div className="how-head">
          <h2 id={`${id}-title`}>{name}</h2>
          <button ref={close} className="pill" onClick={onClose}>
            {t("Close")}
          </button>
        </div>
        {profile === "loading" ? (
          <p className="profile-note" role="status">{t("Loading…")}</p>
        ) : profile === "failed" ? (
          <div className="profile-note" role="alert">
            <p>{t("Could not load the profile.")}</p>
            <button className="pill" onClick={() => setAttempt(attempt + 1)}>
              {t("Try again")}
            </button>
          </div>
        ) : profile.recent.length === 0 ? (
          <p className="profile-note">{t("No matches yet. Quick matches and rooms are kept here; Practice is not.")}</p>
        ) : (
          <History profile={profile} mastery={mastery} vs={vs} onVs={setVs} />
        )}
        <SignIn account={account} busy={busy} />
      </div>
    </div>
  );
}

const PROVIDER_NAMES: Record<Provider, string> = { google: "Google", discord: "Discord" };

/** What went wrong; a sign-in that worked is said by the line beside it. */
const problemText = (outcome: SignInOutcome | null): string | null =>
  outcome === "taken" ? t("That account already belongs to another profile.") : outcome === "failed" ? t("Could not sign in. Try again.") : null;

/** The foot of the profile: whose it is, and the ways to keep it beyond this browser. */
function SignIn({ account, busy }: { account: Account; busy: boolean }) {
  const [on, setOn] = useState<{ providers: Provider[]; signedIn: Provider[] } | null>(null);
  const [outcome, setOutcome] = useState(account.outcome);
  const [stuck, setStuck] = useState(false);
  const [going, setGoing] = useState(false);
  useEffect(() => {
    let gone = false;
    // Said once: the next opening has nothing to report.
    account.outcome = null;
    void Promise.all([account.providers(), account.identity()]).then(([providers, { signedIn }]) => !gone && setOn({ providers, signedIn }));
    return () => {
      gone = true;
    };
  }, [account]);

  const go = (provider: Provider) => {
    setGoing(true);
    setStuck(false);
    setOutcome(null);
    account.signIn(provider).catch(() => {
      setGoing(false);
      setOutcome("failed");
    });
  };
  const signOut = () => {
    setGoing(true);
    setStuck(false);
    setOutcome(null);
    // The page starts afresh: the server must not go on counting this connection's matches to the account.
    account.signOut().then(
      () => location.assign("/"),
      () => {
        setGoing(false);
        setStuck(true);
      },
    );
  };

  const problem = stuck ? t("Could not sign out. Try again.") : problemText(outcome);
  const signedIn = on?.signedIn ?? [];
  const open = (on?.providers ?? []).filter((p) => !signedIn.includes(p));
  const why = busy ? t("Leave the room or stop searching first") : undefined;
  return (
    <div className="profile-foot">
      <p className="settings-note" role="status">
        {problem && <b className="warn">{problem} </b>}
        {signedIn.length > 0
          ? t("Signed in with {{providers}}: this profile is yours in any browser.", { providers: signedIn.map((p) => PROVIDER_NAMES[p]).join(", ") })
          : open.length > 0
            ? t("This profile lives in this browser. Sign in to keep it and to play from anywhere.")
            : on && t("This profile lives in this browser: clear its data and the profile is lost.")}
      </p>
      <div className="row">
        {open.map((p) => (
          <button key={p} className="pill" disabled={busy || going} title={why} onClick={() => go(p)}>
            {signedIn.length > 0 ? t("Add {{provider}}", { provider: PROVIDER_NAMES[p] }) : t("Sign in with {{provider}}", { provider: PROVIDER_NAMES[p] })}
          </button>
        ))}
        {signedIn.length > 0 && (
          <button className="pill" disabled={busy || going} title={why} onClick={signOut}>
            {t("Sign out")}
          </button>
        )}
      </div>
    </div>
  );
}

function History({ profile, mastery, vs, onVs }: { profile: Profile; mastery: MasteryXp | null; vs: Opponents; onVs(vs: Opponents): void }) {
  const records = recordsAgainst(profile, vs);
  const all = total(records);
  return (
    <div className="profile-body">
      <section>
        <div className="profile-sum">
          <Seg<Opponents>
            className="quiet"
            value={vs}
            label={t("Against")}
            options={[
              { id: "players", label: t("Vs players") },
              { id: "bots", label: t("Vs bots") },
            ]}
            onChange={onVs}
          />
          <Score tally={all} />
        </div>
        {records.length === 0 ? (
          <p className="profile-empty">{t("No matches yet.")}</p>
        ) : (
          <ul className="profile-list">
            {records.map((r) => (
              <li key={r.champion}>
                <i className="face">
                  <PickFace pick={r.champion} />
                </i>
                <b>{getChampion(r.champion).name}</b>
                {mastery && <MasteryRing champion={r.champion} xp={mastery[r.champion] ?? 0} />}
                <Score tally={r} />
              </li>
            ))}
          </ul>
        )}
        {profile.rivals.length > 0 && (
          <>
            <h3>{t("Head to head")}</h3>
            <ul className="profile-list">
              {profile.rivals.map((r, i) => (
                <RivalRow key={i} rival={r} />
              ))}
            </ul>
          </>
        )}
      </section>
      <section>
        <h3>{t("Last matches")}</h3>
        <ul className="profile-list matches">
          {profile.recent.map((m) => (
            <MatchRow key={m.id} match={m} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/** "12 : 5" and the share of wins beside it. */
function Score({ tally }: { tally: Tally }) {
  const rate = winRate(tally);
  return (
    <span className="tally" aria-label={t("Won {{won}}, lost {{lost}}", { won: tally.won, lost: tally.lost })}>
      <b>{tally.won}</b> : {tally.lost}
      <small>{rate === null ? "" : `${rate}%`}</small>
    </span>
  );
}

function RivalRow({ rival }: { rival: Rival }) {
  const against = rival.beat + rival.lostTo > 0;
  const together = rival.wonWith + rival.lostWith > 0;
  return (
    <li>
      <b>{rival.name}</b>
      <span className="rival">
        {against && (
          <span>
            <small>{t("against")}</small> <b>{rival.beat}</b> : {rival.lostTo}
          </span>
        )}
        {together && (
          <span>
            <small>{t("together")}</small> <b>{rival.wonWith}</b> : {rival.lostWith}
          </span>
        )}
      </span>
    </li>
  );
}

function MatchRow({ match }: { match: PastMatch }) {
  const language = useLang();
  const when = new Date(match.endedAt).toLocaleString(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const side = (ally: boolean) => match.players.filter((p) => p.ally === ally);
  const verdict = match.left ? t("You left") : match.won === null ? t("Called off") : match.won ? t("Victory") : t("Defeat");
  return (
    <li className={match.won === null ? "off" : match.won ? "won" : "lost"}>
      <span className="match-what">
        <b>{verdict}</b>
        <small>
          {sizeLabel(match.size as TeamSize)} · {match.arena ? `${arenaName(match.arena)} · ` : ""}
          {when}
        </small>
      </span>
      <Faces players={side(true)} />
      <span className="match-score">
        {match.score[0]} : {match.score[1]}
      </span>
      <Faces players={side(false)} />
    </li>
  );
}

function Faces({ players }: { players: readonly PastPlayer[] }) {
  return (
    <span className="faces">
      {players.map((p, i) => {
        const who = p.bot ? t("Bot") : p.name;
        const champion = p.champion ? getChampion(p.champion).name : "";
        return (
          <i key={i} className={p.left ? "face gone" : "face"} title={[who, champion, p.left ? t("left the match") : ""].filter(Boolean).join(" · ")}>
            {p.champion && <PickFace pick={p.champion} />}
          </i>
        );
      })}
    </span>
  );
}

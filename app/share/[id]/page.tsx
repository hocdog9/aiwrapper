import type { Metadata } from "next";
import { OperatorFooter } from "@/app/components/OperatorFooter";
import Link from "next/link";
import { notFound } from "next/navigation";
import ReactMarkdown from "react-markdown";
import { answerVotes } from "@/lib/share-card";
import { createAdminClient } from "@/lib/server/auth";
import type { AnswerComparison } from "@/lib/answer-comparison";
import styles from "./page.module.css";

type ShareRow = { question: string; answer: string; status: string; comparison: AnswerComparison | null; response_count: number; attempted_count: number };

async function loadShare(id: string): Promise<ShareRow | null> {
  if (!/^[A-Za-z0-9_-]{16,32}$/.test(id)) return null;
  const admin = createAdminClient();
  if (!admin) return null;
  const result = await admin.from("answer_shares").select("question,answer,status,comparison,response_count,attempted_count")
    .eq("id", id).is("revoked_at", null).maybeSingle();
  return result.error ? null : result.data as ShareRow | null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const row = await loadShare((await params).id);
  return row ? { title: "Shared answer · Merune", description: row.question.slice(0, 150), robots: { index: false, follow: false } } : {};
}

function Reasoning({ comparison }: { comparison: AnswerComparison }) {
  const comparisons = comparison.kind === "multi_question" ? comparison.questions?.map(item => ({ label: item.question, value: item.comparison })) ?? [] : [{ label: "Model comparison", value: comparison }];
  return <div className={styles.reasoning}>{comparisons.map(({ label, value }, index) => <section key={`${label}-${index}`}>
    <h3>{label}</h3>
    <h4>Shared reasoning</h4>
    {value.sharedReasoning.length ? <ul>{value.sharedReasoning.map((point, i) => <li key={i}>{point.point}<ul>{point.evidence.map(evidence => <li key={evidence.provider}><strong>{evidence.provider}:</strong> {evidence.quote}</li>)}</ul></li>)}</ul> : <p>No shared reasoning was identified.</p>}
    <h4>Conflicting claims</h4>
    {value.conflicts.length ? <ul>{value.conflicts.map((conflict, i) => <li key={i}>{conflict.validation?.contradiction ?? conflict.point}<ul>{conflict.positions.map((position, positionIndex) => <li key={positionIndex}>{position.claim}<ul>{position.evidence.map(evidence => <li key={evidence.provider}><strong>{evidence.provider}:</strong> {evidence.quote}</li>)}</ul></li>)}</ul></li>)}</ul> : <p>No explicit conflicts were identified.</p>}
    {value.reasoningDifferences.length ? <><h4>Different explanations</h4><ul>{value.reasoningDifferences.map((difference, i) => <li key={i}>{difference}</li>)}</ul></> : null}
  </section>)}</div>;
}

export default async function SharedAnswerPage({ params }: { params: Promise<{ id: string }> }) {
  const row = await loadShare((await params).id);
  if (!row) notFound();
  const votes = answerVotes(row.comparison);
  return <main className={styles.page}><div className={styles.shell}>
    <Link className={styles.brand} href="/">Merune</Link>
    <article className={styles.card}>
      <p className={styles.eyebrow}>Shared comparison</p><h1 className={styles.question}>{row.question}</h1>
      <div className={styles.answer}><ReactMarkdown>{row.answer}</ReactMarkdown></div>
      <p className={styles.status}>{row.status}</p>
      {votes.length ? <><h2>Model votes</h2><ul className={styles.votes}>{votes.map((vote, index) => <li key={`${vote.question}-${vote.provider}-${index}`}><span>{vote.question ? `${vote.question} · ` : ""}{vote.provider}</span><strong>{vote.choice}</strong></li>)}</ul></> : null}
      {row.comparison ? <><a className={styles.compare} href="#reasoning">Compare the reasoning</a><div id="reasoning"><Reasoning comparison={row.comparison} /></div></> : null}
    </article>
    <p className={styles.footer}>Shared by a Merune user. Model agreement does not establish correctness. <Link href="/terms#privacy">Privacy</Link></p>
    <OperatorFooter className={styles.footer} />
  </div></main>;
}

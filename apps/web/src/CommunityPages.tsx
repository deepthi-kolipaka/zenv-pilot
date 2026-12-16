import { useCallback, useEffect, useState, type FormEvent } from "react";
import "./CommunityPages.css";

const API = import.meta.env.VITE_API_URL ?? (import.meta.env.PROD ? "" : "http://localhost:3000");
type FeedPost = { id: string; studentName: string; profileImageUrl: string | null; experience: string; videoUrl: string | null; publishedAt: string; likeCount: number; likedByMe: boolean; isMine: boolean; comments: Array<{ id: string; name: string; body: string }> };
async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, { ...init, credentials: "include", headers: { "Content-Type": "application/json", ...init.headers } });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? `Request failed (${response.status})`);
  return result;
}

export function CommunityFeedPage() {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [review, setReview] = useState("");
  const [reviewConsent, setReviewConsent] = useState(false);
  const load = useCallback(async () => {
    try { const data = await request("/api/community/feed"); setPosts(data.posts); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load feed."); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const mutate = async (path: string, method = "POST", body?: unknown) => {
    try { await request(path, { method, body: body === undefined ? undefined : JSON.stringify(body) }); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update feed."); }
  };
  return <main className="community-page"><header><span>ZEN V / STUDENT STORIES</span><h1>Community Feed</h1><p>Stories and video testimonials shared by students who chose to publish.</p><a href="/?page=ambassadors">View Campus Ambassadors</a></header>
    {error && <p className="community-alert" role="alert">{error}</p>}
    <form className="community-review-form" onSubmit={async (event) => { event.preventDefault(); try { await request("/api/community/reviews", { method: "POST", body: JSON.stringify({ experience: review, consentGiven: reviewConsent }) }); setReview(""); setReviewConsent(false); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not publish review."); } }}><h2>Write a review</h2><p>Publishing is optional and requires your unchecked consent.</p><textarea value={review} onChange={(event) => setReview(event.target.value)} minLength={20} maxLength={3000} rows={5} required placeholder="Share your experience with ZenV" /><label><input type="checkbox" checked={reviewConsent} onChange={(event) => setReviewConsent(event.target.checked)} /> I give ZenV permission to publish this written review in the student Community Feed. I can withdraw this permission at any time, which removes the content from the feed. This is optional.</label><button type="submit">Publish written review</button></form>
    {!posts.length && !error && <p className="community-empty">No student stories have been published yet.</p>}
    <div className="community-grid">{posts.map((post) => <article className="community-card" key={post.id}>
      <div className="community-author">{post.profileImageUrl ? <img src={post.profileImageUrl} alt="" /> : <span>{post.studentName[0]}</span>}<div><strong>{post.studentName}</strong><small>{new Date(post.publishedAt).toLocaleDateString()}</small></div></div>
      <p>{post.experience}</p>{post.videoUrl && <><video src={post.videoUrl} controls preload="metadata" aria-label={`${post.studentName}'s testimonial video`} /><a href={post.videoUrl} target="_blank" rel="noreferrer">Open video</a></>}
      <div className="community-actions"><button type="button" onClick={() => void mutate(`/api/community/posts/${post.id}/like`)}>{post.likedByMe ? "♥ Liked" : "♡ Like"} · {post.likeCount}</button><button type="button" onClick={async () => { const url = `${location.origin}/?page=community`; if (navigator.share) await navigator.share({ title: "ZenV student story", text: post.experience, url }); else { await navigator.clipboard.writeText(url); setError("Feed link copied."); } }}>Share</button>
        <button type="button" onClick={() => { const content = document.getElementById(`comments-${post.id}`); content?.scrollIntoView({ behavior: "smooth" }); }}>Comments · {post.comments.length}</button>
        {post.isMine && <button type="button" className="community-withdraw" onClick={() => void mutate(`/api/community/posts/${post.id}/withdraw`)}>Withdraw my consent</button>}</div>
      <div id={`comments-${post.id}`} className="community-comments">{post.comments.map((comment) => <p key={comment.id}><strong>{comment.name}</strong> {comment.body}</p>)}
        <form onSubmit={(event: FormEvent) => { event.preventDefault(); const body = drafts[post.id]?.trim(); if (body) { void mutate(`/api/community/posts/${post.id}/comments`, "POST", { body }); setDrafts((old) => ({ ...old, [post.id]: "" })); } }}><input aria-label="Write a comment" value={drafts[post.id] ?? ""} onChange={(event) => setDrafts((old) => ({ ...old, [post.id]: event.target.value }))} maxLength={2000} placeholder="Add a comment" /><button>Post</button></form>
      </div>
    </article>)}</div>
    <p className="community-note">Publishing consent can be withdrawn at any time. Withdrawal removes the story from feed results.</p>
  </main>;
}

export function AmbassadorShowcasePage() {
  const [people, setPeople] = useState<Array<{ name: string; college: string | null; branch: string | null; profileImageUrl: string | null; season: string; year: number }>>([]);
  useEffect(() => { void request("/api/campus-ambassador/showcase").then((data) => setPeople(data.ambassadors)).catch(() => setPeople([])); }, []);
  return <main className="community-page"><header><span>ZEN V / CAMPUS NETWORK</span><h1>Campus Ambassadors</h1><p>Meet selected students representing ZenV at their colleges.</p><a href="/?page=community">Visit Community Feed</a></header>{!people.length && <p className="community-empty">The showcase is currently empty.</p>}<div className="ambassador-grid">{people.map((person, index) => <article className="ambassador-card" key={`${person.name}-${index}`}>{person.profileImageUrl ? <img src={person.profileImageUrl} alt="" /> : <span className="ambassador-initial">{person.name[0]}</span>}<h2>{person.name}</h2><p>{person.college}{person.branch ? ` · ${person.branch}` : ""}</p><small>{person.season} {person.year}</small></article>)}</div></main>;
}

export function AmbassadorAdminPage() {
  const [status, setStatus] = useState("");
  const [applications, setApplications] = useState<Array<{ id: string; name: string; college: string | null; status: string; motivation: string }>>([]);
  const [cycles, setCycles] = useState<Array<{ id: string; season: string; year: number; opensAt: string; closesAt: string; recruitmentVisible: boolean; showcaseVisible: boolean }>>([]);
  const [cycle, setCycle] = useState({ season: "Spring", year: String(new Date().getFullYear()), opensAt: "", closesAt: "", recruitmentVisible: true, showcaseVisible: true });
  const [capacity, setCapacity] = useState({ cycleId: "", collegeName: "", totalStudentStrength: "" });
  const refresh = useCallback(async () => { try { const [data, cycleData] = await Promise.all([request("/api/admin/campus-ambassador/applications"), request("/api/admin/campus-ambassador/cycles")]); setApplications(data.applications); setCycles(cycleData.cycles); setCapacity((old) => ({ ...old, cycleId: old.cycleId || cycleData.cycles[0]?.id || "" })); setStatus(""); } catch (e) { setStatus(e instanceof Error ? e.message : "Admin access required."); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const saveCycle = async (event: FormEvent) => { event.preventDefault(); try { const data = await request("/api/admin/campus-ambassador/cycles", { method: "PUT", body: JSON.stringify({ ...cycle, year: Number(cycle.year), opensAt: new Date(cycle.opensAt).toISOString(), closesAt: new Date(cycle.closesAt).toISOString() }) }); setCapacity((old) => ({ ...old, cycleId: data.cycle.id })); setStatus("Recruitment cycle saved."); } catch (e) { setStatus(e instanceof Error ? e.message : "Could not save cycle."); } };
  const saveCapacity = async (event: FormEvent) => { event.preventDefault(); try { await request("/api/admin/campus-ambassador/capacity", { method: "POST", body: JSON.stringify({ ...capacity, totalStudentStrength: Number(capacity.totalStudentStrength) }) }); setStatus(`Capacity saved. Maximum places: ${Math.ceil(Number(capacity.totalStudentStrength) / 100)}.`); } catch (e) { setStatus(e instanceof Error ? e.message : "Could not save capacity."); } };
  const review = async (id: string, decision: "approved" | "rejected") => { try { await request(`/api/admin/campus-ambassador/applications/${id}`, { method: "PATCH", body: JSON.stringify({ status: decision }) }); await refresh(); } catch (e) { setStatus(e instanceof Error ? e.message : "Could not review application."); } };
  return <main className="community-page"><header><span>ZEN V / ADMIN</span><h1>Ambassador Program</h1><p>Set cycle dates and visibility, configure college capacity, and review applicants.</p></header>{status && <p className="community-alert" role="status">{status}</p>}
    <div className="admin-program-grid"><form className="community-card" onSubmit={(e) => void saveCycle(e)}><h2>Recruitment cycle</h2><label>Season<select value={cycle.season} onChange={(e) => setCycle({ ...cycle, season: e.target.value })}><option>Spring</option><option>Summer</option><option>Fall</option></select></label><label>Year<input type="number" value={cycle.year} onChange={(e) => setCycle({ ...cycle, year: e.target.value })} required /></label><label>Opens<input type="datetime-local" value={cycle.opensAt} onChange={(e) => setCycle({ ...cycle, opensAt: e.target.value })} required /></label><label>Closes<input type="datetime-local" value={cycle.closesAt} onChange={(e) => setCycle({ ...cycle, closesAt: e.target.value })} required /></label><label><input type="checkbox" checked={cycle.recruitmentVisible} onChange={(e) => setCycle({ ...cycle, recruitmentVisible: e.target.checked })} /> Recruitment visible</label><label><input type="checkbox" checked={cycle.showcaseVisible} onChange={(e) => setCycle({ ...cycle, showcaseVisible: e.target.checked })} /> Showcase visible</label><button>Save cycle</button></form>
      <form className="community-card" onSubmit={(e) => void saveCapacity(e)}><h2>College capacity</h2><label>Cycle<select value={capacity.cycleId} onChange={(e) => setCapacity({ ...capacity, cycleId: e.target.value })} required><option value="">Choose a cycle</option>{cycles.map((item) => <option key={item.id} value={item.id}>{item.season} {item.year}</option>)}</select></label><label>College<input value={capacity.collegeName} onChange={(e) => setCapacity({ ...capacity, collegeName: e.target.value })} required /></label><label>Total student strength<input type="number" min="1" value={capacity.totalStudentStrength} onChange={(e) => setCapacity({ ...capacity, totalStudentStrength: e.target.value })} required /></label><p>Places are calculated as ceil(strength / 100).</p><button>Save capacity</button></form></div>
    <section className="community-card admin-applications"><h2>Applications</h2>{applications.map((app) => <article key={app.id}><div><strong>{app.name}</strong><p>{app.college} · {app.status}</p><p>{app.motivation}</p></div>{app.status === "pending" && <div><button onClick={() => void review(app.id, "approved")}>Approve</button><button onClick={() => void review(app.id, "rejected")}>Reject</button></div>}</article>)}</section>
  </main>;
}

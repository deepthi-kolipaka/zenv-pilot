
import { useEffect, useRef, useState, type FormEvent } from "react";
import { GoogleLogin } from "@react-oauth/google";
import { AnimatePresence, motion } from "framer-motion";
import "./App.css";

const activities = [
  {
    number: "01",
    category: "YOUR STORY",
    title: "Share your journey.",
    description:
      "Tell us what you learned, experienced and discovered during your journey with ZenV.",
    className: "story-card",
    symbol: "✳",
    image:
      "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1200&q=85",
  },
  {
    number: "02",
    category: "YOUR VOICE",
    title: "Make ideas travel.",
    description:
      "Share your LinkedIn contributions and let your experiences reach more people.",
    className: "voice-card",
    symbol: "↗",
    image:
      "https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1000&q=85",
  },
  {
    number: "03",
    category: "YOUR NETWORK",
    title: "Connect great talent.",
    description:
      "Refer people who could become part of the next opportunity.",
    className: "network-card",
    symbol: "∞",
    image:
      "https://images.unsplash.com/photo-1528605248644-14dd04022da1?auto=format&fit=crop&w=1000&q=85",
  },
  {
    number: "04",
    category: "YOUR COMMUNITY",
    title: "Represent your campus.",
    description:
      "Bring your campus community closer to the ZenV experience.",
    className: "campus-card",
    symbol: "✺",
    image:
      "https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1000&q=85",
  },
];

const steps = [
  ["01", "Join the community", "Create your student account and get started."],
  [
    "02",
    "Share your contribution",
    "Submit a story, post, referral or ambassador interest.",
  ],
  [
    "03",
    "Track your journey",
    "Follow your submissions and their approval status.",
  ],
];

type SignupData = {
  name: string;
  email: string;
  password: string;
  otp: string;
};

type AuthScreen = "closed" | "signup" | "login" | "otp" | "success";

const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeFaq, setActiveFaq] = useState<number | null>(0);
  const [authScreen, setAuthScreen] = useState<AuthScreen>("closed");
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [activeDashboardPage, setActiveDashboardPage] = useState("Overview");

  const [signupData, setSignupData] = useState<SignupData>({
    name: "",
    email: "",
    password: "",
    otp: "",
  });

  const [otpDigits, setOtpDigits] = useState<string[]>([
    "", "", "", "", "", "",
  ]);

  const [otpExpiresAt, setOtpExpiresAt] = useState<number | null>(null);
  const [otpNow, setOtpNow] = useState(() => Date.now());

const [linkedinPostUrl, setLinkedinPostUrl] = useState("");
const [linkedinDescription, setLinkedinDescription] = useState("");
const [linkedinConsent, setLinkedinConsent] = useState(false);
const [linkedinBusy, setLinkedinBusy] = useState(false);
const [linkedinError, setLinkedinError] = useState("");
const [linkedinSuccess, setLinkedinSuccess] = useState("");
const [testimonialExperience, setTestimonialExperience] = useState("");
const [testimonialVideoUrl, setTestimonialVideoUrl] = useState("");
const [testimonialConsent, setTestimonialConsent] = useState(false);
const [testimonialBusy, setTestimonialBusy] = useState(false);
const [testimonialError, setTestimonialError] = useState("");
const [testimonialSuccess, setTestimonialSuccess] = useState("");
const [profile, setProfile] = useState({
  name: "",
  email: "",
  country: "",
  state: "",
  college: "",
  branch: "",
  phone: "",
  degree: "",
  currentYear: "",
  graduationYear: "",
  linkedinUrl: "",
  githubUrl: "",
  skills: "",
});

const [profileLoading, setProfileLoading] = useState(false);
const [profileSaving, setProfileSaving] = useState(false);
const [profileError, setProfileError] = useState("");
const [profileSuccess, setProfileSuccess] = useState("");
const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (authScreen !== "otp" || otpExpiresAt === null) return;

    const interval = window.setInterval(() => {
      setOtpNow(Date.now());
    }, 1000);

    return () => window.clearInterval(interval);
  }, [authScreen, otpExpiresAt]);

  const otpSecondsLeft =
    otpExpiresAt === null
      ? 0
      : Math.max(0, Math.ceil((otpExpiresAt - otpNow) / 1000));

  const otpTimeLabel = `${String(
    Math.floor(otpSecondsLeft / 60)
  ).padStart(2, "0")}:${String(otpSecondsLeft % 60).padStart(2, "0")}`;

  const closeMenu = () => setMenuOpen(false);

  const openSignup = () => {
    setAuthScreen("signup");
    setAuthError("");
    setAuthNotice("");
    closeMenu();
  };

  const closeSignup = () => {
    setAuthScreen("closed");
    setAuthError("");
    setAuthNotice("");
  };

  const updateSignup = (field: keyof SignupData, value: string) => {
    setSignupData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const postAuth = async (
    path: string,
    payload: Record<string, string>
  ) => {
    const response = await fetch(`${API_BASE_URL}/api/auth/${path}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        result.error ??
          `The API returned ${response.status}. Check the API terminal and confirm the database migration was applied.`
      );
    }

    return result as {
      message?: string;
      student?: {
        name: string;
        email: string;
      };
    };
  };

const submitLinkedInContribution = async (
  event: FormEvent<HTMLFormElement>
) => {
  event.preventDefault();

  setLinkedinError("");
  setLinkedinSuccess("");

  if (!linkedinConsent) {
    setLinkedinError("Please confirm your consent before submitting.");
    return;
  }

  setLinkedinBusy(true);

  try {
    const response = await fetch(
      `${API_BASE_URL}/api/submissions/linkedin`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postUrl: linkedinPostUrl,
          description: linkedinDescription,
          consentGiven: linkedinConsent,
        }),
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(
        result.error || "Unable to submit your LinkedIn contribution."
      );
    }

    setLinkedinSuccess("Your LinkedIn contribution has been submitted for review.");
    setLinkedinPostUrl("");
    setLinkedinDescription("");
    setLinkedinConsent(false);
  } catch (error) {
    setLinkedinError(
      error instanceof Error ? error.message : "Something went wrong."
    );
  } finally {
    setLinkedinBusy(false);
  }
};
  const submitTestimonial = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setTestimonialBusy(true);
    setTestimonialError("");
    setTestimonialSuccess("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/submissions/testimonial`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            experience: testimonialExperience,
            videoUrl: testimonialVideoUrl,
            consentGiven: testimonialConsent,
          }),
        }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to submit your testimonial."
        );
      }

      setTestimonialSuccess(
        "Your testimonial has been submitted for review."
      );
      setTestimonialExperience("");
      setTestimonialVideoUrl("");
      setTestimonialConsent(false);
    } catch (error) {
      setTestimonialError(
        error instanceof Error ? error.message : "Something went wrong."
      );
    } finally {
      setTestimonialBusy(false);
    }
  };

  const startSignup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");

    try {
      const result = await postAuth("signup", {
        name: signupData.name,
        email: signupData.email,
        password: signupData.password,
      });

      setOtpDigits(["", "", "", "", "", ""]);
      updateSignup("otp", "");
      setOtpExpiresAt(Date.now() + 10 * 60 * 1000);
      setOtpNow(Date.now());
      setAuthScreen("otp");
      setAuthNotice(result.message ?? "Verification code sent.");
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : "Could not start signup."
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const loginStudent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");

    try {
      const result = await postAuth("login", {
        email: signupData.email,
        password: signupData.password,
      });

      if (!result.student) {
        throw new Error("Login response is incomplete.");
      }

      setSignupData((previous) => ({
        ...previous,
        name: result.student!.name,
        email: result.student!.email,
        password: "",
      }));

      setAuthScreen("closed");
      setDashboardOpen(true);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : "Could not log in."
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const loginWithGoogle = async (credential: string) => {
    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });

      const result = await response.json();

      if (!response.ok || !result.student) {
        throw new Error(result.error ?? "Google login failed.");
      }

      setSignupData((previous) => ({
        ...previous,
        name: result.student.name,
        email: result.student.email,
        password: "",
      }));

      setAuthScreen("closed");
      setDashboardOpen(true);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : "Google login failed."
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const verifyEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");

    try {
      const result = await postAuth("verify", {
        email: signupData.email,
        code: signupData.otp,
      });

      setAuthNotice(
        result.message ?? "Email verified. Your account is ready."
      );
      setSignupData((previous) => ({
        ...previous,
        password: "",
        otp: "",
      }));
      setAuthScreen("success");
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : "Could not verify your email."
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const resendOtp = async () => {
    setAuthBusy(true);
    setAuthError("");
    setAuthNotice("");

    try {
      const result = await postAuth("resend", {
        email: signupData.email,
      });

      setOtpDigits(["", "", "", "", "", ""]);
      updateSignup("otp", "");
      setOtpExpiresAt(Date.now() + 10 * 60 * 1000);
      setOtpNow(Date.now());

      setAuthNotice(
        result.message ?? "A new verification code was sent."
      );
    } catch (error) {
      setAuthError(
        error instanceof Error
          ? error.message
          : "Could not resend the code."
      );
    } finally {
      setAuthBusy(false);
    }
  };
  const loadProfile = async () => {
    setProfileLoading(true);
    setProfileError("");
    setProfileSuccess("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/profile`, {
        credentials: "include",
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error ?? "Could not load profile.");
      }

      setProfile({
        name: result.profile.name ?? "",
        email: result.profile.email ?? "",
        country: result.profile.country ?? "",
        state: result.profile.state ?? "",
        college: result.profile.college ?? "",
        branch: result.profile.branch ?? "",
        phone: result.profile.phone ?? "",
        degree: result.profile.degree ?? "",
        currentYear: result.profile.currentYear?.toString() ?? "",
        graduationYear: result.profile.graduationYear?.toString() ?? "",
        linkedinUrl: result.profile.linkedinUrl ?? "",
        githubUrl: result.profile.githubUrl ?? "",
        skills: result.profile.skills ?? "",
      });
    } catch (error) {
      setProfileError(
        error instanceof Error ? error.message : "Could not load profile."
      );
    } finally {
      setProfileLoading(false);
    }
  };
  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileSaving(true);
    setProfileError("");
    setProfileSuccess("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/profile`, {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          country: profile.country,
          state: profile.state,
          college: profile.college,
          branch: profile.branch,
          phone: profile.phone,
          degree: profile.degree,
          currentYear: profile.currentYear
            ? Number(profile.currentYear)
            : null,
          graduationYear: profile.graduationYear
            ? Number(profile.graduationYear)
            : null,
          linkedinUrl: profile.linkedinUrl,
          githubUrl: profile.githubUrl,
          skills: profile.skills,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error ?? "Could not save profile.");
      }

      setProfileSuccess("Profile updated successfully.");
    } catch (error) {
      setProfileError(
        error instanceof Error ? error.message : "Could not save profile."
      );
    } finally {
      setProfileSaving(false);
    }
  };
  if (dashboardOpen) {
    const dashboardPages = [
      { name: "Overview", number: "01" },
      { name: "Testimonials", number: "02" },
      { name: "LinkedIn Contributions", number: "03" },
      { name: "Referrals", number: "04" },
      { name: "Campus Ambassador", number: "05" },
      { name: "My Submissions", number: "06" },
      { name: "My Profile", number: "07" },
    ];

    const pageDescriptions: Record<string, string> = {
      "Testimonials": "Share your experience and tell your ZenV story.",
      "LinkedIn Contributions": "Submit your LinkedIn contributions.",
      "Referrals": "Refer students who may be a good fit for ZenV.",
      "Campus Ambassador": "Register your interest in representing ZenV on campus.",
      "My Submissions": "Review your contributions and their approval status.",
      "My Profile": "View and manage your student profile.",
    };

    return (
      <main className="student-dashboard">
        <aside className="dashboard-sidebar">
          <a className="dashboard-logo" href="#home">
            zen<span>V</span><i>.</i>
          </a>

          <div className="sidebar-label">STUDENT WORKSPACE</div>

          <nav className="dashboard-nav">
            {dashboardPages.map((page) => (
              <button
                key={page.name}
                className={`dashboard-nav-item ${
                  activeDashboardPage === page.name ? "active" : ""
                }`}
                onClick={() => {
  setActiveDashboardPage(page.name);

  if (page.name === "My Profile") {
    void loadProfile();
  }
}}
              >
                <span className="nav-number">{page.number}</span>
                <span>{page.name}</span>
              </button>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <div className="sidebar-user">
              <div className="user-avatar">
                {(signupData.name || "S").charAt(0).toUpperCase()}
              </div>
              <div className="sidebar-user-info">
                <strong>{signupData.name || "Student"}</strong>
                <span>{signupData.email}</span>
              </div>
            </div>

            <button
              className="dashboard-signout"
              onClick={() => setDashboardOpen(false)}
            >
              Sign out
            </button>
          </div>
        </aside>

        <section className="dashboard-content">
          <header className="dashboard-topbar">
            <div>
              <span className="section-kicker">ZENV / STUDENT PILOT</span>
              <p>Student workspace</p>
            </div>
            <span className="dashboard-account-status">
              <span className="status-dot" />
              Email verified
            </span>
          </header>

          {activeDashboardPage === "Overview" ? (

<>
  <section className="overview-hero">
    <div className="overview-hero-content">
      <div className="section-kicker">/ ZENV STUDENT COMMUNITY</div>
      <h1>
        Welcome to your
        <br />
        <span>student community.</span>
      </h1>
      <p>Connect. Contribute. Grow.</p>
      <button
        className="overview-hero-button"
        onClick={() => setActiveDashboardPage("Testimonials")}
      >
        Explore Contributions <span>→</span>
      </button>
    </div>
    <div className="overview-hero-caption">TOGETHER, WE GROW</div>
  </section>

  <section className="overview-contributions">
    <div className="overview-heading">
      <div>
        <div className="section-kicker">/ QUICK ACCESS</div>
        <h2>Make your mark.</h2>
      </div>
      <p>Be a part of something bigger at ZenV.</p>
    </div>

    <div className="overview-photo-grid">
      <button
        className="overview-photo-card testimonial-photo"
        onClick={() => setActiveDashboardPage("Testimonials")}
      >
        <span className="photo-card-number">01 / YOUR STORY</span>
        <span className="photo-card-content">
          <strong>Testimonials</strong>
          <span>Share your journey and inspire others.</span>
          <b>Contribute →</b>
        </span>
      </button>

      <button
        className="overview-photo-card linkedin-photo"
        onClick={() => setActiveDashboardPage("LinkedIn Contributions")}
      >
        <span className="photo-card-number">02 / YOUR VOICE</span>
        <span className="photo-card-content">
          <strong>LinkedIn</strong>
          <span>Showcase your professional side.</span>
          <b>Contribute →</b>
        </span>
      </button>

      <button
        className="overview-photo-card referral-photo"
        onClick={() => setActiveDashboardPage("Referrals")}
      >
        <span className="photo-card-number">03 / YOUR NETWORK</span>
        <span className="photo-card-content">
          <strong>Referrals</strong>
          <span>Help your peers discover opportunities.</span>
          <b>Refer someone →</b>
        </span>
      </button>

      <button
        className="overview-photo-card ambassador-photo"
        onClick={() => setActiveDashboardPage("Campus Ambassador")}
      >
        <span className="photo-card-number">04 / YOUR COMMUNITY</span>
        <span className="photo-card-content">
          <strong>Campus Ambassador</strong>
          <span>Represent, engage and lead on campus.</span>
          <b>Explore →</b>
        </span>
      </button>
    </div>
  </section>

  <section className="overview-bottom-panels">
    <div className="overview-account-panel">
      <div className="section-kicker">/ ACCOUNT STATUS</div>
      <h3>Your account is verified.</h3>
      <p>Your ZenV Student Pilot workspace is ready for your contributions.</p>
    </div>

    <div className="overview-impact-panel">
      <div>
        <div className="section-kicker">/ YOUR NEXT STEP</div>
        <h3>Grow your impact.</h3>
        <p>Contribute, connect and be part of the ZenV community.</p>
      </div>
      <button onClick={() => setActiveDashboardPage("My Profile")}>
        View Profile →
      </button>
    </div>
  </section>
          </>
          ) : activeDashboardPage === "Testimonials" ? (
            <section className="testimonial-workspace">
              <div className="section-kicker">/ YOUR JOURNEY · YOUR STORY</div>
              <h1>Share your ZenV experience.</h1>
              <p className="testimonial-intro">
                Tell us what you learned during the fellowship and share a video
                testimonial about your own experience.
              </p>

              <div className="testimonial-form-card">
                <div className="section-kicker">/ YOUR TESTIMONIAL</div>
                <h2>Tell your story</h2>
                <p>Complete both fields to submit your testimonial for review.</p>

                <form onSubmit={submitTestimonial}>
                  <label htmlFor="testimonial-experience">
                    Describe your experience *
                  </label>
                  <textarea
                    id="testimonial-experience"
                    value={testimonialExperience}
                    onChange={(event) =>
                      setTestimonialExperience(event.target.value)
                    }
                    placeholder="What did you learn? What was your experience like?"
                    minLength={20}
                    maxLength={3000}
                    rows={7}
                    required
                  />

                  <label htmlFor="testimonial-video">
                    Video testimonial link *
                  </label>
                  <input
                    id="testimonial-video"
                    type="url"
                    value={testimonialVideoUrl}
                    onChange={(event) =>
                      setTestimonialVideoUrl(event.target.value)
                    }
                    placeholder="Paste your Google Drive or Dropbox link"
                    maxLength={2000}
                    required
                  />

                  <label className="linkedin-consent">
                    <input
                      type="checkbox"
                      checked={testimonialConsent}
                      onChange={(event) =>
                        setTestimonialConsent(event.target.checked)
                      }
                    />
                    <span>
                      I confirm this is my own testimonial and give ZenV
                      permission to review it for the Student Pilot program. *
                    </span>
                  </label>

                  {testimonialError && (
                    <p className="form-error">{testimonialError}</p>
                  )}

                  {testimonialSuccess && (
                    <p className="form-success">{testimonialSuccess}</p>
                  )}

                  <button
                    type="submit"
                    className="testimonial-submit-button"
                    disabled={testimonialBusy}
                  >
                    {testimonialBusy ? "Submitting..." : "Submit testimonial"}
                  </button>
                </form>
              </div>
            </section>
          ) : activeDashboardPage === "LinkedIn Contributions" ? (
  <section className="linkedin-workspace">
    <div className="section-kicker">/ YOUR VOICE · YOUR IMPACT</div>
    <h1>Share your story.</h1>
    <p className="linkedin-intro">
      Submitted a LinkedIn post about your ZenV experience?
      Share its link here so our team can review your contribution.
    </p>

    <div className="linkedin-form-layout">
      <div className="linkedin-form-card">
        <div className="section-kicker">/ NEW CONTRIBUTION</div>
        <h2>Submit a LinkedIn post</h2>
        <p>Fill in the details below to send your post for review.</p>

        <form onSubmit={submitLinkedInContribution}>
          <label htmlFor="linkedin-post-url">LinkedIn post URL *</label>
          <input
            id="linkedin-post-url"
            type="url"
            placeholder="https://www.linkedin.com/posts/..."
            value={linkedinPostUrl}
            onChange={(event) => setLinkedinPostUrl(event.target.value)}
            required
            maxLength={1000}
          />

          <label htmlFor="linkedin-description">
            Tell us about your post <span>(optional)</span>
          </label>
          <textarea
            id="linkedin-description"
            placeholder="Briefly describe what you shared..."
            value={linkedinDescription}
            onChange={(event) => setLinkedinDescription(event.target.value)}
            maxLength={500}
            rows={5}
          />

          <label className="linkedin-consent">
            <input
              type="checkbox"
              checked={linkedinConsent}
              onChange={(event) => setLinkedinConsent(event.target.checked)}
            />
            <span>
              I confirm that this is my LinkedIn contribution and
              consent to ZenV reviewing it for the Student Pilot program. *
            </span>
          </label>

          {linkedinError && (
            <p className="linkedin-error">{linkedinError}</p>
          )}

          {linkedinSuccess && (
            <p className="linkedin-success">{linkedinSuccess}</p>
          )}

          <button
            className="linkedin-submit-button"
            type="submit"
            disabled={linkedinBusy}
          >
            {linkedinBusy ? "Submitting..." : "Submit contribution →"}
          </button>
        </form>
      </div>

      <aside className="linkedin-guidance-card">
        <div className="section-kicker">/ BEFORE YOU SUBMIT</div>
        <h3>A few things to check.</h3>
        <ul>
          <li>Make sure your LinkedIn post is published.</li>
          <li>Copy the direct URL of the post, not your profile URL.</li>
          <li>Check that the post can be viewed by the review team.</li>
          <li>Submit only your own contribution.</li>
        </ul>
        <div className="linkedin-review-note">
          <span>REVIEW PROCESS</span>
          <strong>Pending review</strong>
          <p>Your contribution will be marked pending after successful submission.</p>
        </div>
      </aside>
    </div>
  </section>

) : activeDashboardPage === "My Profile" ? (
  <section className="profile-page">
    <div className="section-kicker">/ STUDENT WORKSPACE</div>
    <h1>My Profile</h1>
    <p>Manage your personal, academic and professional details.</p>

    {profileLoading ? (
      <p>Loading your profile...</p>
    ) : (
      <form className="profile-form" onSubmit={saveProfile}>
        <div className="profile-section">
          <h3>Personal Details</h3>

          <label>Full Name</label>
          <input value={profile.name} readOnly />

          <label>Email Address</label>
          <input value={profile.email} readOnly />

          <label>Phone Number</label>
          <input
            value={profile.phone}
            onChange={(event) =>
              setProfile({ ...profile, phone: event.target.value })
            }
            placeholder="Enter phone number"
          />

          <label>Country</label>
          <input
            value={profile.country}
            onChange={(event) =>
              setProfile({ ...profile, country: event.target.value })
            }
            placeholder="Enter country"
          />

          <label>State</label>
          <input
            value={profile.state}
            onChange={(event) =>
              setProfile({ ...profile, state: event.target.value })
            }
            placeholder="Enter state"
          />
        </div>

        <div className="profile-section">
          <h3>Academic Details</h3>

          <label>College</label>
          <input
            value={profile.college}
            onChange={(event) =>
              setProfile({ ...profile, college: event.target.value })
            }
            placeholder="Enter college name"
          />

          <label>Branch</label>
          <input
            value={profile.branch}
            onChange={(event) =>
              setProfile({ ...profile, branch: event.target.value })
            }
            placeholder="e.g. CSE, ECE"
          />

          <label>Degree</label>
          <input
            value={profile.degree}
            onChange={(event) =>
              setProfile({ ...profile, degree: event.target.value })
            }
            placeholder="e.g. B.Tech"
          />

          <label>Current Year</label>
          <input
            type="number"
            min="1"
            max="6"
            value={profile.currentYear}
            onChange={(event) =>
              setProfile({ ...profile, currentYear: event.target.value })
            }
            placeholder="e.g. 3"
          />

          <label>Graduation Year</label>
          <input
            type="number"
            min="2020"
            max="2100"
            value={profile.graduationYear}
            onChange={(event) =>
              setProfile({ ...profile, graduationYear: event.target.value })
            }
            placeholder="e.g. 2028"
          />
        </div>

        <div className="profile-section">
          <h3>Professional Details</h3>

          <label>LinkedIn Profile URL</label>
          <input
            type="url"
            value={profile.linkedinUrl}
            onChange={(event) =>
              setProfile({ ...profile, linkedinUrl: event.target.value })
            }
            placeholder="https://linkedin.com/in/..."
          />

          <label>GitHub Profile URL</label>
          <input
            type="url"
            value={profile.githubUrl}
            onChange={(event) =>
              setProfile({ ...profile, githubUrl: event.target.value })
            }
            placeholder="https://github.com/..."
          />

          <label>Skills</label>
          <textarea
            value={profile.skills}
            onChange={(event) =>
              setProfile({ ...profile, skills: event.target.value })
            }
            placeholder="Enter your skills, separated by commas"
          />
        </div>

        {profileError && <p className="profile-error">{profileError}</p>}
        {profileSuccess && <p className="profile-success">{profileSuccess}</p>}

        <button type="submit" disabled={profileSaving}>
          {profileSaving ? "Saving..." : "Save Profile"}
        </button>
      </form>
    )}
  </section>
) : (
  <section className="dashboard-page-placeholder">
    <div className="section-kicker">/ STUDENT WORKSPACE</div>
    <h1>{activeDashboardPage}</h1>
    <p>{pageDescriptions[activeDashboardPage]}</p>
    <div className="page-build-notice">
      <span>SECTION</span>
      <h3>{activeDashboardPage} workspace</h3>
      <p>
        This section is being built. Its forms, data saving and
        submission tracking will be connected in the next steps.
      </p>
    </div>
    <button
      className="back-to-overview"
      onClick={() => setActiveDashboardPage("Overview")}
    >
      Back to overview
    </button>
  </section>
)}


        </section>
      </main>
    );
  }


  return (
    <main>
      <nav className="navbar">
        <a className="brand" href="#home" onClick={closeMenu}>
          zen<span>V</span><i>.</i>
        </a>

        <button
          className="menu-toggle"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle navigation"
          aria-expanded={menuOpen}
        >
          {menuOpen ? "CLOSE −" : "MENU +"}
        </button>

        <div className={`nav-links ${menuOpen ? "nav-open" : ""}`}>
          <a href="#home" onClick={closeMenu}>Home</a>
          <a href="#about" onClick={closeMenu}>About</a>
          <a href="#experiences" onClick={closeMenu}>Experiences</a>
          <a href="#journey" onClick={closeMenu}>How it works</a>
          <a href="#impact" onClick={closeMenu}>Impact</a>
        </div>

        <button className="nav-cta" onClick={openSignup}>
          Sign Up <span>↗</span>
        </button>
      </nav>

      <section className="hero" id="home">
        <div className="hero-topline">
          <span>
            <i className="live-dot" /> ZENV STUDENT PILOT · 2026
          </span>
          <span>BUILT AROUND PEOPLE / 001</span>
        </div>

        <div className="hero-layout">
          <div className="hero-copy">
            <motion.p
              className="eyebrow"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              A SPACE FOR WHAT COMES NEXT
            </motion.p>

            <motion.h1
              initial={{ opacity: 0, y: 35 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8 }}
            >
              Your journey.
              <br />
              Your voice.
              <br />
              <span>Your impact.</span>
            </motion.h1>

            <motion.p
              className="hero-description"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.4, duration: 0.8 }}
            >
              Every experience has a story. Every connection can open a door.
              Be part of a student community turning small contributions into
              meaningful impact.
            </motion.p>

            <div className="hero-actions">
              <button className="button-primary" onClick={openSignup}>
                Become part of it <span>↗</span>
              </button>
              <a className="text-link" href="#experiences">
                Explore experiences <span>↓</span>
              </a>
            </div>

            <div className="hero-footnote">
              <span className="footnote-line" />
              A student-powered initiative by ZenV
            </div>
          </div>

          <motion.div
            className="hero-art"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 1 }}
          >
            <img
              className="hero-photo"
              src="https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=1400&q=85"
              alt="Students sharing ideas together"
            />
            <div className="hero-photo-wash" />
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-sun" />
            <div className="art-shape shape-one" />
            <div className="art-shape shape-two" />
            <div className="art-shape shape-three" />

            <div className="art-caption caption-top">
              <span>IDEAS</span>
              <span>PEOPLE</span>
            </div>

            <div className="art-center-text">
              <span>TOGETHER</span>
              <strong>
                WE
                <br />
                GROW.
              </strong>
            </div>

            <div className="art-caption caption-bottom">
              <span>ZEN V / STUDENT COMMUNITY</span>
              <span>2026 — 2027</span>
            </div>

            <div className="floating-note note-one">
              <span className="note-icon">✳</span>
              <span>Share your story</span>
            </div>

            <div className="floating-note note-two">
              <span className="note-icon">↗</span>
              <span>Make connections</span>
            </div>
          </motion.div>
        </div>

        <div className="hero-bottom">
          <span>SCROLL TO EXPLORE</span>
          <span className="scroll-line" />
          <span>01 — 05</span>
        </div>
      </section>

      <section className="intro-section" id="about">
        <div className="section-kicker">/ THE IDEA BEHIND IT</div>

        <div className="intro-content">
          <h2>
            Not just another
            <br />
            student platform.
            <br />
            <span>A place to take part.</span>
          </h2>

          <div className="intro-aside">
            <p>
              The best communities are built by people who contribute.
              ZenV Pilot gives students one place to share their experiences,
              connect talent and take part in something bigger.
            </p>

            <a href="#journey" className="underlined-link">
              Discover the journey <span>↗</span>
            </a>
          </div>
        </div>

        <div className="intro-stamp">
          ZENV
          <br />
          COMMUNITY
          <br />
          EST. 2026
        </div>
      </section>

      <section className="experience-section" id="experiences">
        <div className="section-heading">
          <div>
            <div className="section-kicker">/ YOUR SPACE TO CONTRIBUTE</div>
            <h2>
              Make it yours<span>.</span>
            </h2>
          </div>

          <p>
            Four ways to participate.
            <br />
            One community moving forward.
          </p>
        </div>

        <div className="bento-grid">
          {activities.map((item, index) => (
            <motion.article
              key={item.number}
              className={`bento-card ${item.className}`}
              style={{
                backgroundImage: `linear-gradient(180deg, rgba(5, 27, 27, .08) 12%, rgba(5, 27, 27, .88) 100%), url(${item.image})`,
              }}
              initial={{ opacity: 0, y: 35 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.55, delay: index * 0.08 }}
            >
              <div className="card-top">
                <span>
                  {item.number} / {item.category}
                </span>
                <span className="card-symbol">{item.symbol}</span>
              </div>

              <div className="card-bottom">
                <h3>{item.title}</h3>
                <p>{item.description}</p>
                <a
                  href="#join"
                  aria-label={`Explore ${item.category}`}
                >
                  Explore contribution <span>↗</span>
                </a>
              </div>

              <div className="card-decoration" />
            </motion.article>
          ))}
        </div>
      </section>

      <section className="statement-section" id="impact">
        <div className="statement-top">
          <span>/ WHAT WE BELIEVE</span>
          <span>PEOPLE FIRST. ALWAYS.</span>
        </div>

        <h2>
          Your next opportunity
          <br />
          could begin with
          <br />
          <span>one connection.</span>
        </h2>

        <div className="statement-bottom">
          <p>
            Share what you know. Introduce someone brilliant.
            Tell a story that helps another student take their next step.
          </p>
          <span className="statement-mark">zenV.</span>
        </div>
      </section>

      <section className="journey-section" id="journey">
        <div className="journey-heading">
          <div className="section-kicker">/ SIMPLE BY DESIGN</div>
          <h2>
            Your journey, <span>in three steps.</span>
          </h2>
          <p>
            Getting involved should be simple. Here's how the pilot works.
          </p>
        </div>

        <div className="steps-grid">
          {steps.map(([number, title, description]) => (
            <div className="step-card" key={number}>
              <span className="step-number">{number}</span>
              <div className="step-line" />
              <h3>{title}</h3>
              <p>{description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="faq-section">
        <div className="faq-intro">
          <div className="section-kicker">/ GOOD TO KNOW</div>
          <h2>
            Questions?
            <br />
            <span>We've got you.</span>
          </h2>
        </div>

        <div className="faq-list">
          {[
            [
              "Who can participate?",
              "The pilot is designed for invited students participating in the ZenV student initiative.",
            ],
            [
              "What can I submit?",
              "You can submit testimonial videos, LinkedIn post links, referrals and campus ambassador sign-up interest.",
            ],
            [
              "Can I track my submissions?",
              "The platform is being built to let students follow submission status and see whether an item is pending, approved or needs attention.",
            ],
            [
              "Will my information be shared?",
              "Consent will be recorded for submissions. The platform will make the purpose of each consent request clear.",
            ],
          ].map(([question, answer], index) => (
            <div className="faq-item" key={question}>
              <button
                className="faq-question"
                onClick={() =>
                  setActiveFaq(activeFaq === index ? null : index)
                }
                aria-expanded={activeFaq === index}
              >
                <span>{question}</span>
                <span className="faq-plus">
                  {activeFaq === index ? "−" : "+"}
                </span>
              </button>

              <AnimatePresence>
                {activeFaq === index && (
                  <motion.p
                    className="faq-answer"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                  >
                    {answer}
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </section>

      <section className="join-section" id="join">
        <div className="join-orb" />
        <div className="section-kicker">/ YOUR INVITATION</div>

        <h2>
          Be part of
          <br />
          <span>what's next.</span>
        </h2>

        <p>
          Bring your ideas, your experience and your energy.
          There's a place for your contribution here.
        </p>

        <button className="button-dark" onClick={openSignup}>
          Join the Pilot <span>↗</span>
        </button>

        <div className="join-note">
          STUDENT CONTRIBUTIONS START HERE · ZENV PILOT
        </div>
      </section>

      <footer className="footer">
        <a className="brand footer-brand" href="#home">
          zen<span>V</span><i>.</i>
        </a>

        <p>A community built through student contributions.</p>

        <div className="footer-links">
          <a href="#about">About</a>
          <a href="#experiences">Experiences</a>
          <a href="#journey">How it works</a>
          <a href="#home">Back to top ↑</a>
        </div>

        <span className="copyright">© ZENV PILOT 2026</span>
      </footer>

      {/* SIGNUP AND EMAIL VERIFICATION */}

      <AnimatePresence>
        {authScreen !== "closed" && (
          <motion.div
            className="auth-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                closeSignup();
              }
            }}
          >
            <motion.div
              className="auth-panel"
              initial={{ opacity: 0, y: 30, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20 }}
            >
              <button
                className="auth-close"
                onClick={closeSignup}
                aria-label="Close signup"
              >
                ×
              </button>

              <div className="auth-brand">
                zen<span>V</span>.
              </div>

              <div className="section-kicker">
                / ZENV STUDENT PILOT
              </div>

              {authScreen === "signup" && (
                <>
                  <div className="auth-progress">STEP 01 / 02</div>

                  <h2>
                    Create your
                    <br />
                    <span>account.</span>
                  </h2>

                  <p>
                    Start your journey with the ZenV student community.
                  </p>

                  <form onSubmit={startSignup}>
                    <label htmlFor="signup-name">Full name</label>
                    <input
                      id="signup-name"
                      required
                      type="text"
                      autoComplete="name"
                      placeholder="Enter your full name"
                      value={signupData.name}
                      onChange={(event) =>
                        updateSignup("name", event.target.value)
                      }
                    />

                    <label htmlFor="signup-email">Email address</label>
                    <input
                      id="signup-email"
                      required
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={signupData.email}
                      onChange={(event) =>
                        updateSignup("email", event.target.value)
                      }
                    />

                    <label htmlFor="signup-password">Password</label>
                    <input
                      id="signup-password"
                      required
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      placeholder="At least 8 characters"
                      value={signupData.password}
                      onChange={(event) =>
                        updateSignup("password", event.target.value)
                      }
                    />

                    <button
                      className="auth-submit"
                      type="submit"
                      disabled={authBusy}
                    >
                      {authBusy ? "Creating account..." : "Continue"}
                    </button>
                  </form>

                  <button
                    className="auth-back"
                    onClick={() => {
                      setAuthScreen("login");
                      setAuthError("");
                      setAuthNotice("");
                    }}
                    disabled={authBusy}
                  >
                    Already have an account? Log in
                  </button>
                </>
              )}

              {authScreen === "login" && (
                <>
                  <div className="auth-progress">STUDENT LOGIN</div>

                  <h2>
                    Welcome
                    <br />
                    <span>back.</span>
                  </h2>

                  <p>
                    Log in to continue to your ZenV student dashboard.
                  </p>

                  <form onSubmit={loginStudent}>
                    <label htmlFor="login-email">Email address</label>
                    <input
                      id="login-email"
                      required
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      value={signupData.email}
                      onChange={(event) =>
                        updateSignup("email", event.target.value)
                      }
                    />

                    <label htmlFor="login-password">Password</label>
                    <input
                      id="login-password"
                      required
                      type="password"
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={signupData.password}
                      onChange={(event) =>
                        updateSignup("password", event.target.value)
                      }
                    />

                    <button
                      className="auth-submit"
                      type="submit"
                      disabled={authBusy}
                    >
                      {authBusy ? "Logging in..." : "Log in"}
                    </button>
                  </form>

                  <div className="google-login">
                    <GoogleLogin
                      onSuccess={(response) => {
                        if (response.credential) {
                          void loginWithGoogle(response.credential);
                        } else {
                          setAuthError(
                            "Google did not return a credential."
                          );
                        }
                      }}
                      onError={() => {
                        setAuthError(
                          "Google sign-in failed. Please try again."
                        );
                      }}
                    />
                  </div>

                  <button
                    className="auth-back"
                    onClick={() => {
                      setAuthScreen("signup");
                      setAuthError("");
                      setAuthNotice("");
                    }}
                    disabled={authBusy}
                  >
                    Don't have an account? Create one
                  </button>
                </>
              )}

              {authScreen === "otp" && (
                <>
                  <div className="auth-progress">STEP 02 / 02</div>

                  <h2>
                    Verify your
                    <br />
                    <span>email.</span>
                  </h2>

                  <p>
                    Hi {signupData.name}. Your six-digit verification code
                    was sent to {signupData.email}.
                  </p>

                  <form onSubmit={verifyEmail}>
                    <label htmlFor="signup-otp">
                      Email verification code
                    </label>

                    <div
                      className="otp-input-group"
                      role="group"
                      aria-label="Six-digit verification code"
                    >
                      {otpDigits.map((digit, index) => (
                        <input
                          key={index}
                          ref={(element) => {
                            otpInputRefs.current[index] = element;
                          }}
                          className="otp-digit"
                          type="text"
                          inputMode="numeric"
                          autoComplete={
                            index === 0 ? "one-time-code" : "off"
                          }
                          maxLength={1}
                          pattern="[0-9]"
                          aria-label={`OTP digit ${index + 1}`}
                          value={digit}
                          onChange={(event) => {
                            const value = event.target.value.replace(
                              /\D/g,
                              ""
                            );
                            const nextDigits = [...otpDigits];

                            if (value.length > 1) {
                              const pastedDigits = value
                                .slice(0, 6)
                                .split("");
                              const updatedDigits = [
                                "", "", "", "", "", "",
                              ];

                              pastedDigits.forEach((number, i) => {
                                updatedDigits[i] = number;
                              });

                              setOtpDigits(updatedDigits);
                              updateSignup(
                                "otp",
                                updatedDigits.join("")
                              );

                              otpInputRefs.current[
                                Math.min(pastedDigits.length, 5)
                              ]?.focus();
                              return;
                            }

                            nextDigits[index] = value.slice(-1);
                            setOtpDigits(nextDigits);
                            updateSignup("otp", nextDigits.join(""));

                            if (value && index < 5) {
                              otpInputRefs.current[index + 1]?.focus();
                            }
                          }}
                          onKeyDown={(event) => {
                            if (
                              event.key === "Backspace" &&
                              !otpDigits[index] &&
                              index > 0
                            ) {
                              otpInputRefs.current[index - 1]?.focus();
                            }
                          }}
                        />
                      ))}
                    </div>

                    <div className="otp-countdown" aria-live="polite">
                      {otpSecondsLeft > 0 ? (
                        <>
                          Code expires in <strong>{otpTimeLabel}</strong>
                        </>
                      ) : (
                        <span className="otp-expired">
                          Your code has expired. Request a new one.
                        </span>
                      )}
                    </div>

                    <button
                      className="auth-submit"
                      type="submit"
                      disabled={
                        authBusy ||
                        signupData.otp.length !== 6 ||
                        otpSecondsLeft === 0
                      }
                    >
                      {authBusy ? "Verifying..." : "Verify email"}
                    </button>
                  </form>

                  <button
                    className="auth-back"
                    onClick={resendOtp}
                    disabled={authBusy}
                  >
                    Resend code
                  </button>

                  <button
                    className="auth-back"
                    onClick={() => setAuthScreen("signup")}
                    disabled={authBusy}
                  >
                    Change account details
                  </button>
                </>
              )}

              {authScreen === "success" && (
                <>
                  <div className="auth-progress">EMAIL VERIFIED</div>

                  <h2>
                    Your account
                    <br />
                    <span>is ready.</span>
                  </h2>

                  <p>
                    {authNotice ||
                      "Your ZenV student account has been created."}
                  </p>

                  <button
                    className="auth-submit"
                    onClick={() => {
                      setAuthScreen("closed");
                      setDashboardOpen(true);
                    }}
                  >
                    Continue to dashboard
                  </button>
                </>
              )}

              {authError && (
                <p
                  className="auth-feedback auth-error"
                  role="alert"
                >
                  {authError}
                </p>
              )}

              {authNotice && authScreen !== "success" && (
                <p className="auth-feedback" role="status">
                  {authNotice}
                </p>
              )}

              <div className="auth-footer">
                YOUR JOURNEY. YOUR VOICE. YOUR IMPACT.
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

export default App;

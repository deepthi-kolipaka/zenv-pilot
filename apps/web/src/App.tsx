
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useGoogleOAuth, type CredentialResponse } from "@react-oauth/google";
import { AnimatePresence, motion } from "framer-motion";
import { AmbassadorAdminPage, AmbassadorShowcasePage, CommunityFeedPage } from "./CommunityPages";
import "./App.css";

const PROJECT_TITLE = "ZenCube Pilot – Referral and Testimonial Tracker";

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
  referralCode: string;
};
type ReferralDetails = {
  referralCode: string;
  statistics: {
    total: number;
    verified: number;
    pendingVerification: number;
  };
  referrals: Array<{
    name: string;
    signedUpAt: string;
    status: "verified" | "pending";
  }>;
};
type StudentSubmission = {
  id: string;
  type: string;
  title: string;
  description: string;
  submittedAt: string;
  status: string;
  statusLabel: string;
  url: string | null;
  adminNote: string | null;
  reviewedAt: string | null;
};
type CampusAmbassadorApplication = {
  id: string;
  motivation: string;
  promotionPlan: string;
  organizedEvents: boolean;
  linkedinUrl: string | null;
  agreementAccepted: boolean;
  status: string;
  submittedAt: string;
  updatedAt: string;
  reviewedAt: string | null;
  publicConsent?: boolean;
};
type CampusAmbassadorData = {
  student: { name: string; email: string; college: string | null; branch: string | null; currentYear: number | null; courseDurationYears?: number | null; graduationYear?: number | null };
  application: CampusAmbassadorApplication | null;
  cycle?: { id: string; season: string; year: number; opensAt: string; closesAt: string } | null;
};

function isReferralDetails(value: unknown): value is ReferralDetails {
  if (!value || typeof value !== "object") return false;
  const details = value as Partial<ReferralDetails>;
  return typeof details.referralCode === "string" &&
    !!details.statistics &&
    Number.isFinite(details.statistics.total) &&
    Number.isFinite(details.statistics.verified) &&
    Number.isFinite(details.statistics.pendingVerification) &&
    Array.isArray(details.referrals) &&
    details.referrals.every((referral) =>
      !!referral &&
      typeof referral.name === "string" &&
      typeof referral.signedUpAt === "string" &&
      (referral.status === "verified" || referral.status === "pending")
    );
}

function isStudentSubmissionsResponse(
  value: unknown
): value is { submissions: StudentSubmission[] } {
  if (!value || typeof value !== "object" || !("submissions" in value)) return false;
  const submissions = value.submissions;
  return Array.isArray(submissions) && submissions.every((item) =>
    !!item &&
    typeof item.id === "string" &&
    typeof item.type === "string" &&
    typeof item.title === "string" &&
    typeof item.description === "string" &&
    typeof item.submittedAt === "string" &&
    typeof item.status === "string" &&
    typeof item.statusLabel === "string" &&
    (item.url === null || typeof item.url === "string") &&
    (item.adminNote === null || typeof item.adminNote === "string") &&
    (item.reviewedAt === null || typeof item.reviewedAt === "string")
  );
}
type AuthScreen =
  | "closed"
  | "signup"
  | "login"
  | "otp"
  | "profile"
  | "success";

const API_BASE_URL =
  import.meta.env.VITE_API_URL ??
  (import.meta.env.PROD ? "" : "http://localhost:3000");

type GoogleLoginCallbacks = {
  current: {
    onSuccess: (response: CredentialResponse) => void;
    onError: () => void;
  };
};

type GoogleIdentityApi = {
  initialize: (config: {
    client_id: string;
    callback: (response: CredentialResponse) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: { type: "standard"; theme: "outline"; size: "large" }
  ) => void;
};

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdentityApi } };
    __zenvGoogleIdentityInitialized?: boolean;
    __zenvActiveGoogleLoginCallbacks?: GoogleLoginCallbacks | null;
    __zenvGoogleButtonContainers?: WeakSet<HTMLElement>;
  }
}

function ZenVGoogleLoginButton({
  onSuccess,
  onError,
}: {
  onSuccess: (response: CredentialResponse) => void;
  onError: () => void;
}) {
  const { clientId, scriptLoadedSuccessfully } = useGoogleOAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const callbacksRef = useRef({ onSuccess, onError });
  callbacksRef.current = { onSuccess, onError };

  useEffect(() => {
    const identityApi = window.google?.accounts?.id;
    const container = containerRef.current;
    if (!scriptLoadedSuccessfully || !clientId || !identityApi || !container) return;

    window.__zenvActiveGoogleLoginCallbacks = callbacksRef;

    if (!window.__zenvGoogleIdentityInitialized) {
      identityApi.initialize({
        client_id: clientId,
        callback: (response) => {
          const callbacks = window.__zenvActiveGoogleLoginCallbacks?.current;
          if (response?.credential) callbacks?.onSuccess(response);
          else callbacks?.onError();
        },
      });
      window.__zenvGoogleIdentityInitialized = true;
    }

    window.__zenvGoogleButtonContainers ??= new WeakSet<HTMLElement>();
    if (!window.__zenvGoogleButtonContainers.has(container)) {
      identityApi.renderButton(container, {
        type: "standard",
        theme: "outline",
        size: "large",
      });
      window.__zenvGoogleButtonContainers.add(container);
    }

    return () => {
      if (window.__zenvActiveGoogleLoginCallbacks === callbacksRef) {
        window.__zenvActiveGoogleLoginCallbacks = null;
      }
    };
  }, [clientId, scriptLoadedSuccessfully]);

  return <div className="google-login" ref={containerRef} />;
}

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeFaq, setActiveFaq] = useState<number | null>(0);
  const [authScreen, setAuthScreen] = useState<AuthScreen>("closed");
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [activeDashboardPage, setActiveDashboardPage] = useState("Overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);

  const [signupData, setSignupData] = useState<SignupData>({
  name: "",
  email: "",
  password: "",
  otp: "",
  referralCode: "",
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
const [testimonialMethod, setTestimonialMethod] = useState<"upload" | "link">("upload");
const [testimonialVideoFile, setTestimonialVideoFile] = useState<File | null>(null);
const [testimonialConsentFile, setTestimonialConsentFile] = useState<File | null>(null);
const [testimonialVideoPreview, setTestimonialVideoPreview] = useState("");
const [testimonialConsent, setTestimonialConsent] = useState(false);
const [testimonialFeedConsent, setTestimonialFeedConsent] = useState(false);
const [testimonialBusy, setTestimonialBusy] = useState(false);
const [testimonialError, setTestimonialError] = useState("");
const [testimonialSuccess, setTestimonialSuccess] = useState("");
useEffect(() => {
  if (!testimonialVideoFile) {
    setTestimonialVideoPreview("");
    return;
  }

  const previewUrl = URL.createObjectURL(testimonialVideoFile);
  setTestimonialVideoPreview(previewUrl);

  return () => URL.revokeObjectURL(previewUrl);
}, [testimonialVideoFile]);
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
  courseDurationYears: "",
  graduationYear: "",
  linkedinUrl: "",
  githubUrl: "",
  skills: "",
  profileImageUrl: "",
  referralCode: "",
  emailVerified: false,
});

const [profileLoading, setProfileLoading] = useState(false);
const [profileSaving, setProfileSaving] = useState(false);
const [profileError, setProfileError] = useState("");
const [profilePhotoFile, setProfilePhotoFile] = useState<File | null>(null);
const [profilePhotoPreview, setProfilePhotoPreview] = useState("");
const [profilePhotoSaving, setProfilePhotoSaving] = useState(false);
const [profilePhotoError, setProfilePhotoError] = useState("");
const [profileStep, setProfileStep] = useState(0);
const [profileOverview, setProfileOverview] = useState(false);
const [referralDetails, setReferralDetails] = useState<ReferralDetails | null>(null);
const [referralLoading, setReferralLoading] = useState(false);
const [referralError, setReferralError] = useState("");
const [referralFeedback, setReferralFeedback] = useState("");
const [mySubmissions, setMySubmissions] = useState<StudentSubmission[]>([]);
const [mySubmissionsLoading, setMySubmissionsLoading] = useState(false);
const [mySubmissionsError, setMySubmissionsError] = useState("");
const [submissionTypeFilter, setSubmissionTypeFilter] = useState("all");
const [submissionStatusFilter, setSubmissionStatusFilter] = useState("all");
const [overviewSearch, setOverviewSearch] = useState("");
const [ambassadorData, setAmbassadorData] = useState<CampusAmbassadorData | null>(null);
const [ambassadorLoading, setAmbassadorLoading] = useState(false);
const [ambassadorSaving, setAmbassadorSaving] = useState(false);
const [ambassadorError, setAmbassadorError] = useState("");
const [ambassadorSuccess, setAmbassadorSuccess] = useState("");
const [ambassadorMotivation, setAmbassadorMotivation] = useState("");
const [ambassadorPromotionPlan, setAmbassadorPromotionPlan] = useState("");
const [ambassadorOrganizedEvents, setAmbassadorOrganizedEvents] = useState<boolean | null>(null);
const [ambassadorLinkedinUrl, setAmbassadorLinkedinUrl] = useState("");
const [ambassadorAgreement, setAmbassadorAgreement] = useState(false);
const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);
const profilePhotoInputRef = useRef<HTMLInputElement>(null);

useEffect(() => {
  if (!profilePhotoFile) {
    setProfilePhotoPreview("");
    return;
  }

  const previewUrl = URL.createObjectURL(profilePhotoFile);
  setProfilePhotoPreview(previewUrl);
  return () => URL.revokeObjectURL(previewUrl);
}, [profilePhotoFile]);

useEffect(() => {
  if (!mobileNavOpen && !quickActionsOpen) return;
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      setMobileNavOpen(false);
      setQuickActionsOpen(false);
    }
  };
  window.addEventListener("keydown", closeOnEscape);
  return () => window.removeEventListener("keydown", closeOnEscape);
}, [mobileNavOpen, quickActionsOpen]);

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

  const loadMySubmissions = async () => {
    setMySubmissionsLoading(true);
    setMySubmissionsError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/submissions`, {
        credentials: "include",
      });
      const responseText = await response.text();
      let result: unknown;

      try {
        result = JSON.parse(responseText);
      } catch {
        const bodyPreview = responseText.trim().slice(0, 250);
        throw new Error(
          `Submissions endpoint returned a non-JSON response (HTTP ${response.status}).${bodyPreview ? ` Server response: ${bodyPreview}` : ""}`
        );
      }

      if (!response.ok) {
        const serverError = result && typeof result === "object" &&
          "error" in result && typeof result.error === "string"
          ? result.error
          : `Could not load submissions (HTTP ${response.status}).`;
        throw new Error(serverError);
      }

      if (!isStudentSubmissionsResponse(result)) {
        throw new Error("The submissions endpoint returned an unexpected response.");
      }
      setMySubmissions(result.submissions);
    } catch (error) {
      setMySubmissionsError(
        error instanceof Error ? error.message : "Could not load submissions."
      );
    } finally {
      setMySubmissionsLoading(false);
    }
  };

  const loadOverviewData = () => {
    void loadMySubmissions();
    void loadReferrals();
  };

  const loadCampusAmbassadorApplication = async () => {
    setAmbassadorLoading(true);
    setAmbassadorError("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/campus-ambassador/application`, { credentials: "include" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not load your application.");
      const data = result as CampusAmbassadorData;
      setAmbassadorData(data);
      const application = data.application;
      setAmbassadorMotivation(application?.motivation ?? "");
      setAmbassadorPromotionPlan(application?.promotionPlan ?? "");
      setAmbassadorOrganizedEvents(application ? application.organizedEvents : null);
      setAmbassadorLinkedinUrl(application?.linkedinUrl ?? "");
      setAmbassadorAgreement(application?.agreementAccepted ?? false);
    } catch (error) {
      setAmbassadorError(error instanceof Error ? error.message : "Could not load your application.");
    } finally {
      setAmbassadorLoading(false);
    }
  };

  const submitCampusAmbassadorApplication = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAmbassadorError("");
    setAmbassadorSuccess("");
    if (ambassadorOrganizedEvents === null) {
      setAmbassadorError("Please answer whether you have organized college events or activities.");
      return;
    }
    if (!ambassadorAgreement) {
      setAmbassadorError("Please accept the Campus Ambassador agreement before submitting.");
      return;
    }
    setAmbassadorSaving(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/campus-ambassador/application`, {
        method: ambassadorData?.application ? "PUT" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ motivation: ambassadorMotivation, promotionPlan: ambassadorPromotionPlan, organizedEvents: ambassadorOrganizedEvents, linkedinUrl: ambassadorLinkedinUrl, agreementAccepted: ambassadorAgreement }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Could not save your application.");
      setAmbassadorSuccess(result.message ?? "Your application has been saved.");
      await loadCampusAmbassadorApplication();
      void loadMySubmissions();
    } catch (error) {
      setAmbassadorError(error instanceof Error ? error.message : "Could not save your application.");
    } finally {
      setAmbassadorSaving(false);
    }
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
    void loadMySubmissions();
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
    let finalVideoUrl = testimonialVideoUrl.trim();
    let consentImageUrl = "";

    const uploadToCloudinary = async (file: File): Promise<string> => {
      // Get a secure upload signature from our backend.
      const signatureResponse = await fetch(
        `${API_BASE_URL}/api/uploads/cloudinary-signature`,
        {
          method: "POST",
          credentials: "include",
        }
      );

      const signatureData = await signatureResponse.json();

      if (!signatureResponse.ok) {
        throw new Error(
          signatureData.error || "Could not prepare file upload."
        );
      }

      // Upload the file directly to Cloudinary.
      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", signatureData.apiKey);
      formData.append("timestamp", String(signatureData.timestamp));
      formData.append("folder", signatureData.folder);
      formData.append("signature", signatureData.signature);

      const uploadResponse = await fetch(
        `https://api.cloudinary.com/v1_1/${signatureData.cloudName}/auto/upload`,
        {
          method: "POST",
          body: formData,
        }
      );

      const uploadData = await uploadResponse.json();

      if (!uploadResponse.ok || !uploadData.secure_url) {
        throw new Error(
          uploadData.error?.message || "Cloudinary file upload failed."
        );
      }

      return uploadData.secure_url;
    };

    // Upload video and consent screenshot if the student selected file upload.
    if (testimonialMethod === "upload") {
      if (!testimonialVideoFile) {
        throw new Error("Please select your testimonial video.");
      }

      if (!testimonialConsentFile) {
        throw new Error("Please upload your consent screenshot.");
      }

      finalVideoUrl = await uploadToCloudinary(testimonialVideoFile);
      consentImageUrl = await uploadToCloudinary(testimonialConsentFile);
    }

    // Submit the testimonial and uploaded file URLs to our backend.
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
          videoUrl: finalVideoUrl,
          consentImageUrl,
          submissionMethod: testimonialMethod,
          consentGiven: testimonialConsent,
          publishToCommunity: testimonialFeedConsent,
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
    setTestimonialVideoFile(null);
    setTestimonialConsentFile(null);
    setTestimonialConsent(false);
    setTestimonialMethod("upload");
    void loadMySubmissions();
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
  referralCode: signupData.referralCode.trim().toUpperCase(),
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
      void loadProfile();
      loadOverviewData();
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
      void loadProfile();
      loadOverviewData();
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
      setProfile((previous) => ({
  ...previous,
  name: signupData.name,
  email: signupData.email,
}));
setProfileStep(0);
setProfileError("");
setAuthScreen("profile");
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
  async function loadProfile() {
    setProfileLoading(true);
    setProfileError("");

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
        courseDurationYears: result.profile.courseDurationYears?.toString() ?? "",
        graduationYear: result.profile.graduationYear?.toString() ?? "",
        linkedinUrl: result.profile.linkedinUrl ?? "",
        githubUrl: result.profile.githubUrl ?? "",
        skills: result.profile.skills ?? "",
        profileImageUrl: result.profile.profileImageUrl ?? "",
        referralCode: result.profile.referralCode ?? "",
        emailVerified: result.profile.emailVerified === true,
      });
      setProfileOverview(true);
    } catch (error) {
      setProfileError(
        error instanceof Error ? error.message : "Could not load profile."
      );
    } finally {
      setProfileLoading(false);
    }
  }

  const loadReferrals = async () => {
    setReferralLoading(true);
    setReferralError("");
    setReferralFeedback("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/referrals`, {
        credentials: "include",
      });
      const responseText = await response.text();
      let result: unknown;

      try {
        result = JSON.parse(responseText);
      } catch {
        const contentType = response.headers.get("content-type") ?? "unknown content type";
        const bodyPreview = responseText.trim().slice(0, 300);
        throw new Error(
          `Referral endpoint returned a non-JSON response (HTTP ${response.status}, ${contentType}).${bodyPreview ? ` Server response: ${bodyPreview}` : ""}`
        );
      }

      if (!response.ok) {
        const serverError =
          result && typeof result === "object" &&
          "error" in result && typeof result.error === "string"
            ? result.error
            : `Referral request failed with HTTP ${response.status}.`;
        throw new Error(serverError);
      }

      if (!isReferralDetails(result)) {
        throw new Error("Referral endpoint returned JSON in an unexpected format.");
      }
      setReferralDetails(result);
    } catch (error) {
      setReferralError(error instanceof Error ? error.message : "Could not load referrals.");
    } finally {
      setReferralLoading(false);
    }
  };

  const copyReferralText = async (text: string) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }

    const input = document.createElement("textarea");
    input.value = text;
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    if (!copied) throw new Error("Clipboard access is unavailable in this browser.");
  };

  const copyReferralCode = async () => {
    if (!referralDetails) return;
    try {
      await copyReferralText(referralDetails.referralCode);
      setReferralFeedback("Referral code copied.");
    } catch {
      setReferralFeedback("Could not copy the referral code. Please select and copy it.");
    }
  };

  const shareReferralCode = async () => {
    if (!referralDetails) return;
    const message = `Join me in the ZenV Student Pilot. Use my referral code: ${referralDetails.referralCode}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join the ZenV Student Pilot", text: message });
        setReferralFeedback("Invitation shared.");
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    try {
      await copyReferralText(message);
      setReferralFeedback("Invitation copied. Share it with a friend.");
    } catch {
      setReferralFeedback("Could not share or copy the invitation in this browser.");
    }
  };

  const saveOnboardingProfile = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setProfileSaving(true);
    setProfileError("");

    try {
      const response = await fetch(`${API_BASE_URL}/api/profile`, {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: profile.name,
          country: profile.country,
          state: profile.state,
          college: profile.college,
          branch: profile.branch,
          phone: profile.phone,
          degree: profile.degree,
          currentYear: profile.currentYear
            ? Number(profile.currentYear)
            : null,
          courseDurationYears: profile.courseDurationYears ? Number(profile.courseDurationYears) : null,
          graduationYear: profile.graduationYear
            ? Number(profile.graduationYear)
            : null,
          linkedinUrl: profile.linkedinUrl,
          githubUrl: profile.githubUrl,
          skills: profile.skills,
        }),
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.error ?? "Could not save your profile.");
      }

      setAuthScreen("closed");
      setDashboardOpen(true);
      setActiveDashboardPage("Overview");
      void loadProfile();
      loadOverviewData();
    } catch (error) {
      setProfileError(
        error instanceof Error
          ? error.message
          : "Could not save your profile."
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const skipProfileSetup = () => {
    setAuthScreen("closed");
    setDashboardOpen(true);
    setActiveDashboardPage("Overview");
    void loadProfile();
    loadOverviewData();
  };
const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();

  setProfileSaving(true);
  setProfileError("");

  try {
    const response = await fetch(`${API_BASE_URL}/api/profile`, {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: profile.name,
        country: profile.country,
        state: profile.state,
        college: profile.college,
        branch: profile.branch,
        phone: profile.phone,
        degree: profile.degree,
        currentYear: profile.currentYear
          ? Number(profile.currentYear)
          : null,
        courseDurationYears: profile.courseDurationYears ? Number(profile.courseDurationYears) : null,
        graduationYear: profile.graduationYear
          ? Number(profile.graduationYear)
          : null,
        linkedinUrl: profile.linkedinUrl,
        githubUrl: profile.githubUrl,
        skills: profile.skills,
      }),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.error || "Failed to save profile.");
    }

    const saved = result.profile;
    if (saved) {
      setProfile((previous) => ({
        ...previous,
        name: saved.name ?? previous.name,
        email: saved.email ?? previous.email,
        country: saved.country ?? "",
        state: saved.state ?? "",
        college: saved.college ?? "",
        branch: saved.branch ?? "",
        phone: saved.phone ?? "",
        degree: saved.degree ?? "",
        currentYear: saved.currentYear?.toString() ?? "",
        courseDurationYears: saved.courseDurationYears?.toString() ?? "",
        graduationYear: saved.graduationYear?.toString() ?? "",
        linkedinUrl: saved.linkedinUrl ?? "",
        githubUrl: saved.githubUrl ?? "",
        skills: saved.skills ?? "",
        referralCode: saved.referralCode ?? previous.referralCode,
        emailVerified: saved.emailVerified ?? previous.emailVerified,
      }));
    }
    setProfileOverview(true);
  } catch (error) {
    setProfileError(
      error instanceof Error
        ? error.message
        : "Failed to save profile."
    );
  } finally {
    setProfileSaving(false);
  }
};

const editProfile = () => {
  setProfileStep(0);
  setProfileOverview(false);
  setProfileError("");
};

const selectProfilePhoto = (event: ChangeEvent<HTMLInputElement>) => {
  const file = event.currentTarget.files?.[0];
  event.currentTarget.value = "";
  if (!file) return;

  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
  if (!allowedTypes.has(file.type.toLowerCase())) {
    setProfilePhotoError("Choose a JPG, JPEG, PNG, or WebP image.");
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    setProfilePhotoError("Your photo must be 5 MB or smaller.");
    return;
  }

  setProfilePhotoError("");
  setProfilePhotoFile(file);
};

const uploadProfilePhoto = async () => {
  if (!profilePhotoFile) return;

  setProfilePhotoSaving(true);
  setProfilePhotoError("");
  try {
    const form = new FormData();
    form.append("photo", profilePhotoFile);
    const response = await fetch(`${API_BASE_URL}/api/profile/photo`, {
      method: "POST",
      credentials: "include",
      body: form,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "Could not upload your photo.");

    setProfile((previous) => ({ ...previous, profileImageUrl: result.profileImageUrl ?? "" }));
    setProfilePhotoFile(null);
  } catch (error) {
    setProfilePhotoError(error instanceof Error ? error.message : "Could not upload your photo.");
  } finally {
    setProfilePhotoSaving(false);
  }
};

const removeProfilePhoto = async () => {
  setProfilePhotoSaving(true);
  setProfilePhotoError("");
  try {
    const response = await fetch(`${API_BASE_URL}/api/profile/photo`, {
      method: "DELETE",
      credentials: "include",
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error ?? "Could not remove your photo.");

    setProfile((previous) => ({ ...previous, profileImageUrl: "" }));
    setProfilePhotoFile(null);
  } catch (error) {
    setProfilePhotoError(error instanceof Error ? error.message : "Could not remove your photo.");
  } finally {
    setProfilePhotoSaving(false);
  }
};

const profilePhotoWidget = (
  <article className="profile-photo-card">
    <div className="profile-photo-control">
      <div className="profile-avatar-wrap">
        {profilePhotoPreview || profile.profileImageUrl ? (
          <img className="profile-avatar" src={profilePhotoPreview || profile.profileImageUrl} alt={`${profile.name || "Student"} profile`} />
        ) : (
          <div className="profile-avatar profile-avatar-initials" aria-hidden="true">
            {(profile.name || "S").trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("")}
          </div>
        )}
        {profilePhotoSaving && <span className="profile-photo-uploading" role="status"><span className="profile-photo-spinner" />Uploading</span>}
        <button className="profile-photo-camera" type="button" onClick={() => profilePhotoInputRef.current?.click()} aria-label={profile.profileImageUrl ? "Change profile photo" : "Upload profile photo"} disabled={profilePhotoSaving}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l1.5-2h7L17 7h3v12H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
        </button>
      </div>
      <input ref={profilePhotoInputRef} className="profile-photo-input" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={selectProfilePhoto} />
      <div className="profile-photo-actions">
        {profilePhotoFile ? (
          <>
            <button className="profile-photo-save" type="button" onClick={() => void uploadProfilePhoto()} disabled={profilePhotoSaving}>{profilePhotoSaving ? "Uploading…" : "Save photo"}</button>
            <button className="profile-photo-cancel" type="button" onClick={() => { setProfilePhotoFile(null); setProfilePhotoError(""); }} disabled={profilePhotoSaving}>Cancel</button>
          </>
        ) : (
          <>
            <button className="profile-photo-select" type="button" onClick={() => profilePhotoInputRef.current?.click()} disabled={profilePhotoSaving}>{profile.profileImageUrl ? "Change photo" : "Upload photo"}</button>
            {profile.profileImageUrl && <button className="profile-photo-remove" type="button" onClick={() => void removeProfilePhoto()} disabled={profilePhotoSaving}>Remove</button>}
          </>
        )}
      </div>
      {profilePhotoError && <p className="profile-photo-error" role="alert">{profilePhotoError}</p>}
      <small className="profile-photo-hint">JPG, PNG or WebP · up to 5 MB</small>
    </div>
    <div className="profile-photo-copy"><h2>Profile photo</h2><p>Choose a clear photo so your campus community can recognize you.</p></div>
  </article>
);

const validateProfileStep = () => {
  const invalidUrl = (value: string) => {
    if (!value.trim()) return false;
    try {
      const url = new URL(value);
      return url.protocol !== "https:" && url.protocol !== "http:";
    } catch {
      return true;
    }
  };

  if (profileStep === 1) {
    const year = profile.currentYear ? Number(profile.currentYear) : null;
    const graduationYear = profile.graduationYear ? Number(profile.graduationYear) : null;
    if (year !== null && (!Number.isInteger(year) || year < 1 || year > 10)) {
      setProfileError("Current year must be between 1 and 10.");
      return false;
    }
    if (graduationYear !== null && (!Number.isInteger(graduationYear) || graduationYear < 2020 || graduationYear > 2100)) {
      setProfileError("Enter a valid graduation year.");
      return false;
    }
  }
  if (profileStep === 0 && !profile.name.trim()) {
    setProfileError("Enter your full name to continue.");
    return false;
  }
  if (profileStep === 2 && (invalidUrl(profile.linkedinUrl) || invalidUrl(profile.githubUrl))) {
    setProfileError("Enter a valid http or https profile URL.");
    return false;
  }
  setProfileError("");
  return true;
};

const goToNextProfileStep = () => {
  if (validateProfileStep()) setProfileStep((step) => Math.min(step + 1, 2));
};
  const standalonePage = new URLSearchParams(window.location.search).get("page");
  if (standalonePage === "community") return <CommunityFeedPage />;
  if (standalonePage === "ambassadors") return <AmbassadorShowcasePage />;
  if (standalonePage === "ambassador-admin") return <AmbassadorAdminPage />;

  if (dashboardOpen) {
    const submissionTypes = [...new Set(mySubmissions.map((submission) => submission.type))].sort();
    const submissionStatuses = [...new Map(
      mySubmissions.map((submission) => [submission.status, submission.statusLabel])
    ).entries()].sort((left, right) => left[1].localeCompare(right[1]));
    const visibleSubmissions = mySubmissions
      .filter((submission) => submissionTypeFilter === "all" || submission.type === submissionTypeFilter)
      .filter((submission) => submissionStatusFilter === "all" || submission.status === submissionStatusFilter)
      .sort((left, right) => Date.parse(right.submittedAt) - Date.parse(left.submittedAt));
    const overviewSubmissions = [...mySubmissions].sort((left, right) => Date.parse(right.submittedAt) - Date.parse(left.submittedAt));
    const contributionSubmissions = overviewSubmissions.filter((submission) => submission.type !== "Referral");
    const testimonialCount = overviewSubmissions.filter((submission) => submission.type === "Testimonial").length;
    const ambassadorSubmission = overviewSubmissions.find((submission) => submission.type === "Campus Ambassador");
    const overviewSearchTerm = overviewSearch.trim().toLowerCase();
    const recentOverviewSubmissions = overviewSubmissions
      .filter((submission) => !overviewSearchTerm || `${submission.type} ${submission.title} ${submission.description} ${submission.statusLabel}`.toLowerCase().includes(overviewSearchTerm))
      .slice(0, 5);
    const activityMonths = Array.from({ length: 6 }, (_, index) => {
      const date = new Date();
      date.setDate(1);
      date.setMonth(date.getMonth() - (5 - index));
      const monthKey = `${date.getFullYear()}-${date.getMonth()}`;
      const count = overviewSubmissions.filter((submission) => {
        const submitted = new Date(submission.submittedAt);
        return `${submitted.getFullYear()}-${submitted.getMonth()}` === monthKey;
      }).length;
      return { label: date.toLocaleDateString(undefined, { month: "short" }), count };
    });
    const maxActivity = Math.max(1, ...activityMonths.map((month) => month.count));

    const dashboardPages = [
      { name: "Overview", number: "01" },
      { name: "Testimonials", number: "02" },
      { name: "Community Feed", number: "03" },
      { name: "LinkedIn Contributions", number: "04" },
      { name: "Referrals", number: "05" },
      { name: "Campus Ambassador", number: "06" },
      { name: "My Submissions", number: "07" },
      { name: "My Profile", number: "08" },
    ];

    const selectDashboardPage = (pageName: string) => {
      setActiveDashboardPage(pageName);
      setMobileNavOpen(false);
      setQuickActionsOpen(false);
      if (pageName === "My Profile") void loadProfile();
      if (pageName === "Referrals") void loadReferrals();
      if (pageName === "My Submissions") void loadMySubmissions();
      if (pageName === "Campus Ambassador") void loadCampusAmbassadorApplication();
    };

    const signOut = async () => {
      try {
        await fetch(`${API_BASE_URL}/api/auth/logout`, { method: "POST", credentials: "include" });
      } catch {
        // Clear the local dashboard state even if the API is temporarily unreachable.
      } finally {
        setDashboardOpen(false);
        setActiveDashboardPage("Overview");
        setMobileNavOpen(false);
        setQuickActionsOpen(false);
        setSignupData({ name: "", email: "", password: "", otp: "", referralCode: "" });
        setProfile({ name: "", email: "", country: "", state: "", college: "", branch: "", phone: "", degree: "", currentYear: "", courseDurationYears: "", graduationYear: "", linkedinUrl: "", githubUrl: "", skills: "", profileImageUrl: "", referralCode: "", emailVerified: false });
        setProfileOverview(false);
        setMySubmissions([]);
      }
    };

    const mobileQuickActions = [
      { title: "Submit Testimonial", page: "Testimonials" },
      { title: "Apply for Campus Ambassador", page: "Campus Ambassador" },
      { title: "LinkedIn Post", page: "LinkedIn Contributions" },
      { title: "Refer a Student", page: "Referrals" },
    ];

    const pageDescriptions: Record<string, string> = {
      "Testimonials": "Share your experience and tell your ZenV story.",
      "Community Feed": "Explore student stories and manage your publishing consent.",
      "LinkedIn Contributions": "Submit your LinkedIn contributions.",
      "Referrals": "Refer students who may be a good fit for ZenV.",
      "Campus Ambassador": "Apply to represent ZenV at your college and build your campus community.",
      "My Submissions": "Review your contributions and their approval status.",
      "My Profile": "View and manage your student profile.",
    };

    return (
      <main className={`student-dashboard ${activeDashboardPage === "Overview" ? "peach-overview-shell" : ""}`}>
        <header className="mobile-dashboard-header">
          <button className="mobile-dashboard-brand" type="button" onClick={() => selectDashboardPage("Overview")} aria-label="Go to dashboard overview">
            <img src="/zenv-logo.jpg" alt="" />
            <span>ZenV</span>
          </button>
          <span className="mobile-dashboard-page-title">{activeDashboardPage}</span>
          <button className="mobile-dashboard-user" type="button" onClick={() => selectDashboardPage("My Profile")} aria-label={`Open ${signupData.name || "student"}'s profile`}>
            {profile.profileImageUrl ? <img src={profile.profileImageUrl} alt="" /> : (signupData.name || "S").trim().charAt(0).toUpperCase()}
          </button>
          <button className="mobile-nav-toggle" type="button" aria-label={mobileNavOpen ? "Close dashboard navigation" : "Open dashboard navigation"} aria-expanded={mobileNavOpen} aria-controls="mobile-dashboard-navigation" onClick={() => setMobileNavOpen((open) => !open)}>
            <span aria-hidden="true">{mobileNavOpen ? "×" : "☰"}</span>
          </button>
        </header>

        {mobileNavOpen && <div className="mobile-nav-backdrop" onClick={() => setMobileNavOpen(false)}>
          <nav className="mobile-nav-panel" id="mobile-dashboard-navigation" aria-label="Student dashboard navigation" onClick={(event) => event.stopPropagation()}>
            <div className="mobile-nav-student">
              <span className="mobile-nav-avatar">{profile.profileImageUrl ? <img src={profile.profileImageUrl} alt="" /> : (signupData.name || "S").trim().charAt(0).toUpperCase()}</span>
              <span><strong>{signupData.name || "Student"}</strong><small>{signupData.email || ""}</small></span>
              <button type="button" onClick={() => selectDashboardPage("My Profile")}>My Profile</button>
            </div>
            <div className="mobile-nav-links">
              {dashboardPages.map((page) => <button type="button" key={page.name} className={activeDashboardPage === page.name ? "active" : ""} onClick={() => selectDashboardPage(page.name)}><span>{page.number}</span>{page.name}</button>)}
            </div>
            <button className="mobile-nav-signout" type="button" onClick={() => void signOut()}>Sign out</button>
          </nav>
        </div>}

        <aside className="dashboard-sidebar">
          <a className="dashboard-logo" href="#home" aria-label={PROJECT_TITLE}>
            <img src="/zenv-logo.jpg" alt="ZenV" />
            <span>{PROJECT_TITLE}</span>
          </a>

          <div className="sidebar-label">STUDENT WORKSPACE</div>

          <nav className="dashboard-nav">
            {dashboardPages.map((page) => (
              <button
                key={page.name}
                className={`dashboard-nav-item ${
                  activeDashboardPage === page.name ? "active" : ""
                }`}
                onClick={() => selectDashboardPage(page.name)}
              >
                <span className="nav-icon" aria-hidden="true">{({ Overview: "⌂", Testimonials: "✎", "Community Feed": "◎", "LinkedIn Contributions": "↗", Referrals: "♧", "Campus Ambassador": "✦", "My Submissions": "≡", "My Profile": "◉" } as Record<string, string>)[page.name]}</span>
                <span className="nav-number">{page.number}</span>
                <span>{page.name}</span>
              </button>
            ))}
          </nav>

          <div className="sidebar-bottom">
            <div className="sidebar-user">
              <div className="user-avatar">
                {profile.profileImageUrl ? <img src={profile.profileImageUrl} alt="" /> : (signupData.name || "S").trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("")}
              </div>
              <div className="sidebar-user-info">
                <strong>{signupData.name || "Student"}</strong>
                <span>{signupData.email}</span>
              </div>
            </div>

            <button
              className="dashboard-signout"
              onClick={() => void signOut()}
            >
              Sign out
            </button>
          </div>
        </aside>

        <section className="dashboard-content">
          <header className={`dashboard-topbar ${activeDashboardPage === "Overview" ? "overview-topbar" : ""}`}>
            {activeDashboardPage === "Overview" ? (
              <>
                <div className="dashboard-header-brand"><img src="/zenv-logo.jpg" alt="" /><strong>{PROJECT_TITLE}</strong></div>
                <label className="overview-search"><span aria-hidden="true">⌕</span><input aria-label="Search your recent activity" placeholder="Search your activity" value={overviewSearch} onChange={(event) => setOverviewSearch(event.target.value)} /><kbd>/</kbd></label>
                <button className="overview-account-button" type="button" onClick={() => { setActiveDashboardPage("My Profile"); void loadProfile(); }} aria-label={`Open profile for ${signupData.name || "student"}`}>
                  <span>{profile.profileImageUrl ? <img src={profile.profileImageUrl} alt="" /> : (signupData.name || "S").trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("")}</span><span className="overview-account-copy"><strong>{signupData.name || "Student"}</strong><small>Student account</small></span><span className="overview-account-chevron" aria-hidden="true">⌄</span>
                </button>
              </>
            ) : (
              <><div className="dashboard-header-brand"><img src="/zenv-logo.jpg" alt="" /><strong>{PROJECT_TITLE}</strong></div><span className="dashboard-account-status"><span className="status-dot" />Email verified</span></>
            )}
          </header>

          {activeDashboardPage === "Overview" ? (
            <>
  <section className="overview-hero">
    <div className="overview-hero-content">
      <div className="overview-hero-kicker"><span /> YOUR ZENV SPACE</div>
      <p className="overview-greeting">A good day to grow.</p>
      <h1>Welcome back,<br /><span>{signupData.name.trim().split(/\s+/)[0] || "there"}.</span></h1>
      <p className="overview-hero-description">Your ideas, connections and experiences help shape what comes next.</p>
      <button className="overview-hero-button" onClick={() => { setActiveDashboardPage("Campus Ambassador"); void loadCampusAmbassadorApplication(); }}>Explore opportunities <span aria-hidden="true">↗</span></button>
    </div>
    <div className="overview-hero-art" aria-hidden="true"><span className="overview-art-orbit orbit-one"/><span className="overview-art-orbit orbit-two"/><span className="overview-art-sun"/><span className="overview-art-leaf leaf-one"/><span className="overview-art-leaf leaf-two"/><span className="overview-art-stem"/><span className="overview-art-caption">GROW AT YOUR OWN PACE</span></div>
  </section>

  <section className="overview-stat-grid" aria-label="Your activity at a glance">
    <article className="overview-stat-card"><span className="overview-stat-icon stat-icon-peach">↗</span><span className="overview-stat-label">Total submissions</span><strong>{mySubmissionsLoading ? "—" : contributionSubmissions.length}</strong><small>Contributions shared</small></article>
    <article className="overview-stat-card"><span className="overview-stat-icon stat-icon-rose">♧</span><span className="overview-stat-label">Referrals sent</span><strong>{referralDetails ? referralDetails.statistics.total : "—"}</strong><small>{referralDetails ? `${referralDetails.statistics.verified} verified` : referralError ? "Could not load referrals" : "Your growing network"}</small></article>
    <article className="overview-stat-card"><span className="overview-stat-icon stat-icon-cream">✎</span><span className="overview-stat-label">Testimonials</span><strong>{mySubmissionsLoading ? "—" : testimonialCount}</strong><small>Stories you have shared</small></article>
    <article className="overview-stat-card overview-ambassador-stat"><span className="overview-stat-icon stat-icon-cocoa">✦</span><span className="overview-stat-label">Campus Ambassador</span><strong className="overview-ambassador-value">{ambassadorSubmission?.statusLabel ?? (mySubmissionsLoading ? "Loading" : "Not applied")}</strong><small>{ambassadorSubmission ? "Application status" : "Your campus, your impact"}</small></article>
  </section>

  <section className="overview-main-grid">
    <article className="overview-panel overview-activity-panel">
      <div className="overview-section-heading"><div><span className="overview-eyebrow">YOUR JOURNEY</span><h2>Activity overview</h2></div><span className="overview-period">Last 6 months</span></div>
      {mySubmissionsLoading ? <p className="overview-loading">Loading your activity…</p> : <div className="overview-chart" role="img" aria-label={`Monthly activity for the last six months: ${activityMonths.map((month) => `${month.label} ${month.count}`).join(", ")}`}>
        {activityMonths.map((month) => <div className="overview-chart-column" key={`${month.label}-${month.count}`}><span className="overview-chart-count">{month.count || ""}</span><div className="overview-chart-track"><span style={{ height: `${month.count ? Math.max(12, month.count / maxActivity * 100) : 3}%` }} /></div><small>{month.label}</small></div>)}
      </div>}
      <p className="overview-chart-caption">Submitted contributions and referral activity by month.</p>
    </article>

    <article className="overview-panel overview-actions-panel">
      <div className="overview-section-heading"><div><span className="overview-eyebrow">GET INVOLVED</span><h2>Quick actions</h2></div></div>
      <div className="overview-quick-actions">
        <button type="button" onClick={() => setActiveDashboardPage("Testimonials")}><span className="quick-action-mark mark-peach">✎</span><span><strong>Submit testimonial</strong><small>Share your story</small></span><b aria-hidden="true">↗</b></button>
        <button type="button" onClick={() => setActiveDashboardPage("LinkedIn Contributions")}><span className="quick-action-mark mark-rose">↗</span><span><strong>Share LinkedIn contribution</strong><small>Show what you are building</small></span><b aria-hidden="true">↗</b></button>
        <button type="button" onClick={() => { setActiveDashboardPage("Referrals"); void loadReferrals(); }}><span className="quick-action-mark mark-ivory">♧</span><span><strong>Send a referral</strong><small>Invite a friend to ZenV</small></span><b aria-hidden="true">↗</b></button>
        <button type="button" onClick={() => { setActiveDashboardPage("Campus Ambassador"); void loadCampusAmbassadorApplication(); }}><span className="quick-action-mark mark-cocoa">✦</span><span><strong>Apply as ambassador</strong><small>Represent your campus</small></span><b aria-hidden="true">↗</b></button>
      </div>
    </article>
  </section>

  <section className="overview-panel overview-recent-panel">
    <div className="overview-section-heading"><div><span className="overview-eyebrow">KEEP TRACK</span><h2>Recent submissions</h2></div><button type="button" className="overview-view-all" onClick={() => { setActiveDashboardPage("My Submissions"); void loadMySubmissions(); }}>View all <span aria-hidden="true">↗</span></button></div>
    {mySubmissionsLoading ? <p className="overview-loading">Loading recent activity…</p> : mySubmissionsError ? <div className="overview-recent-message"><span>{mySubmissionsError}</span><button type="button" onClick={loadOverviewData}>Try again</button></div> : recentOverviewSubmissions.length ? (
      <div className="overview-recent-list">{recentOverviewSubmissions.map((submission) => <article className="overview-recent-row" key={submission.id}><span className="overview-recent-mark" aria-hidden="true">{submission.type === "Referral" ? "♧" : submission.type === "Testimonial" ? "✎" : submission.type === "Campus Ambassador" ? "✦" : "↗"}</span><span className="overview-recent-copy"><strong>{submission.title}</strong><small>{submission.type} · {new Date(submission.submittedAt).toLocaleDateString()}</small></span><span className={`overview-recent-status status-${submission.status.replace(/[^a-z0-9]+/g, "-")}`}>{submission.statusLabel}</span></article>)}</div>
    ) : <p className="overview-loading">{overviewSearchTerm ? "No recent records match your search." : "Your recent contributions and referral activity will appear here."}</p>}
  </section>
</>
          ) : activeDashboardPage === "Community Feed" ? (
  <section><CommunityFeedPage /></section>
          ) : activeDashboardPage === "Testimonials" ? (
            <section className="testimonial-workspace">
              <div className="section-kicker">/ YOUR JOURNEY · YOUR STORY</div>
              <h1>Share your ZenV experience.</h1>
              <p className="testimonial-intro">
                Tell us what you learned during the fellowship and share a video
                testimonial about your own experience.
              </p>

   <div className="testimonial-layout">
  <div className="testimonial-form-card">
    <div className="section-kicker">/ YOUR TESTIMONIAL</div>
    <h2>Share your ZenV experience.</h2>
    <p className="testimonial-card-intro">
      Every experience has a story. Tell us yours and share your journey
      with the ZenV community.
    </p>

    <form onSubmit={submitTestimonial}>
      <label htmlFor="testimonial-experience">
        Your experience *
      </label>

      <textarea
        id="testimonial-experience"
        value={testimonialExperience}
        onChange={(event) =>
          setTestimonialExperience(event.target.value)
        }
        placeholder="What did you learn? What challenges did you overcome? How was your experience?"
        minLength={20}
        maxLength={3000}
        rows={6}
        required
      />

      <div className="testimonial-field-heading">
        <label>Share your video *</label>
        <span>Choose your preferred method</span>
      </div>

      <div className="testimonial-method-switch">
        <button
          type="button"
          className={testimonialMethod === "upload" ? "active" : ""}
          onClick={() => setTestimonialMethod("upload")}
        >
          <span>01</span> Upload video
        </button>

        <button
          type="button"
          className={testimonialMethod === "link" ? "active" : ""}
          onClick={() => setTestimonialMethod("link")}
        >
          <span>02</span> Video link
        </button>
      </div>

      {testimonialMethod === "upload" ? (
        <div className="testimonial-upload-section">
          <label className="testimonial-upload-zone">
            <input
              type="file"
              accept="video/*"
              onChange={(event) =>
                setTestimonialVideoFile(event.target.files?.[0] ?? null)
              }
              required
            />
            <span className="testimonial-upload-icon">↑</span>
            <strong>
              {testimonialVideoFile
                ? testimonialVideoFile.name
                : "Choose your testimonial video"}
            </strong>
            <span>Click here to browse files from your device</span>
            <small>Video files only</small>
          </label>

          {testimonialVideoPreview && (
            <div className="testimonial-video-preview">
              <video
                src={testimonialVideoPreview}
                controls
                width="100%"
              />
              <span>VIDEO PREVIEW</span>
            </div>
          )}

          <label className="testimonial-field-label">
            Consent screenshot *
          </label>

          <label className="testimonial-consent-upload">
            <input
              type="file"
              accept="image/*"
              onChange={(event) =>
                setTestimonialConsentFile(event.target.files?.[0] ?? null)
              }
              required
            />
            <span className="testimonial-consent-icon">+</span>
            <span>
              <strong>
                {testimonialConsentFile
                  ? testimonialConsentFile.name
                  : "Upload consent evidence"}
              </strong>
              <small>Select a screenshot from your device</small>
            </span>
          </label>
        </div>
      ) : (
        <div className="testimonial-link-section">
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
            placeholder="https://drive.google.com/..."
            maxLength={2000}
            required
          />
          <small>
            Paste a shareable Google Drive or Dropbox video link.
          </small>
        </div>
      )}

      <div className="testimonial-consent-box">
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
      </div>

      <div className="testimonial-consent-box community-opt-in">
        <label className="linkedin-consent">
          <input type="checkbox" checked={testimonialFeedConsent} onChange={(event) => setTestimonialFeedConsent(event.target.checked)} />
          <span>I give ZenV permission to publish this testimonial video and written experience in the student Community Feed. I can withdraw this permission at any time, which removes the content from the feed. This is optional.</span>
        </label>
      </div>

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
        {testimonialBusy ? "Submitting..." : "Submit testimonial →"}
      </button>

      <p className="testimonial-submit-note">
        Your submission will be sent for admin review.
      </p>
    </form>
  </div>

  <aside className="testimonial-guidance-card">
    <div className="section-kicker">/ YOUR CONTRIBUTION</div>
    <div className="testimonial-guidance-art">
      <span>ZEN V</span>
      <strong>Your journey.<br />Your story.</strong>
      <p>Real experiences help build a stronger community.</p>
    </div>

    <h3>Before you submit</h3>
    <ul>
      <li>Share your genuine ZenV experience.</li>
      <li>Make sure your video is accessible.</li>
      <li>Upload your consent screenshot when uploading a video file.</li>
      <li>Submit only content that belongs to you.</li>
    </ul>

    <div className="testimonial-review-status">
      <span>REVIEW STATUS</span>
      <strong>Pending review</strong>
      <p>Our team will review your submission before approval.</p>
    </div>
  </aside>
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

          ) : activeDashboardPage === "Campus Ambassador" ? (
  <section className="campus-ambassador-page">
    <div className="section-kicker">/ YOUR COMMUNITY</div>
    <h1>Become a ZenV Campus Ambassador</h1>
    <p className="campus-ambassador-intro">Represent ZenV at your college, connect with students and help build a growing community.</p>
    <p className="campus-ambassador-intro">Eligibility: students must have a valid current year and course duration. Final-year students cannot apply. Check the current recruitment cycle and your profile details before submitting.</p>
    {ambassadorData?.cycle && <p className="campus-ambassador-status">{ambassadorData.cycle.season} {ambassadorData.cycle.year} applications: {new Date(ambassadorData.cycle.opensAt).toLocaleDateString()} – {new Date(ambassadorData.cycle.closesAt).toLocaleDateString()}</p>}
    {ambassadorData && !ambassadorData.cycle && !ambassadorData.application && <p className="campus-ambassador-status">Applications are currently closed. Check back for the next recruitment cycle.</p>}
    {ambassadorLoading ? <div className="campus-ambassador-message">Loading your application...</div> : ambassadorError && !ambassadorData ? (
      <div className="campus-ambassador-alert" role="alert"><p>{ambassadorError}</p><button type="button" onClick={() => void loadCampusAmbassadorApplication()}>Try again</button></div>
    ) : ambassadorData ? (
      <>
        {ambassadorSuccess && <p className="campus-ambassador-success" role="status">{ambassadorSuccess}</p>}
        {ambassadorError && <p className="campus-ambassador-error" role="alert">{ambassadorError}</p>}
        {ambassadorData.application && <div className={`campus-ambassador-status status-${ambassadorData.application.status}`}><span>Application status</span><strong>{ambassadorData.application.status.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())}</strong>{ambassadorData.application.reviewedAt && <small>Reviewed {new Date(ambassadorData.application.reviewedAt).toLocaleDateString()}</small>}</div>}
        {ambassadorData.application?.status === "approved" && <label className="campus-ambassador-agreement"><input type="checkbox" checked={ambassadorData.application.publicConsent === true} onChange={async (event) => { try { const response = await fetch(`${API_BASE_URL}/api/campus-ambassador/showcase/consent`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ consent: event.target.checked }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error); await loadCampusAmbassadorApplication(); } catch (error) { setAmbassadorError(error instanceof Error ? error.message : "Could not update showcase consent."); } }} /><span>I agree to display my name, college, branch and profile photo on the public Campus Ambassador showcase. I can withdraw consent at any time.</span></label>}
        {!ambassadorData.application && <div className="campus-ambassador-status status-new"><strong>You have not applied yet.</strong><span>Complete the application below to tell us about your interest.</span></div>}
        <form className="campus-ambassador-form" onSubmit={submitCampusAmbassadorApplication}>
          <section className="campus-ambassador-card">
            <h2>Your student details</h2><p>These details come from your ZenV profile.</p>
            <div className="campus-ambassador-profile-grid">
              <label>Full name<input value={ambassadorData.student.name} readOnly /></label>
              <label>Email<input value={ambassadorData.student.email} readOnly /></label>
              <label>College<input value={ambassadorData.student.college ?? "Not added to profile"} readOnly /></label>
              <label>Branch<input value={ambassadorData.student.branch ?? "Not added to profile"} readOnly /></label>
              <label>Current academic year<input value={ambassadorData.student.currentYear ? `Year ${ambassadorData.student.currentYear}` : "Not added to profile"} readOnly /></label>
            </div>
          </section>
          <section className="campus-ambassador-card campus-ambassador-questions">
            <h2>Your application</h2>
            {ambassadorData.application && ambassadorData.application.status !== "pending" && <p>This application has been reviewed and can no longer be edited.</p>}
            <label>Why do you want to become a ZenV Campus Ambassador?<textarea value={ambassadorMotivation} onChange={(event) => setAmbassadorMotivation(event.target.value)} minLength={20} maxLength={3000} rows={5} required disabled={!!ambassadorData.application && ambassadorData.application.status !== "pending"} /></label>
            <label>How would you promote ZenV in your college?<textarea value={ambassadorPromotionPlan} onChange={(event) => setAmbassadorPromotionPlan(event.target.value)} minLength={20} maxLength={3000} rows={5} required disabled={!!ambassadorData.application && ambassadorData.application.status !== "pending"} /></label>
            <fieldset disabled={!!ambassadorData.application && ambassadorData.application.status !== "pending"}><legend>Have you participated in organizing college events or activities?</legend><label className="campus-ambassador-radio"><input type="radio" name="ambassador-events" checked={ambassadorOrganizedEvents === true} onChange={() => setAmbassadorOrganizedEvents(true)} required /> Yes</label><label className="campus-ambassador-radio"><input type="radio" name="ambassador-events" checked={ambassadorOrganizedEvents === false} onChange={() => setAmbassadorOrganizedEvents(false)} /> No</label></fieldset>
            <label>LinkedIn profile URL (optional)<input type="url" value={ambassadorLinkedinUrl} onChange={(event) => setAmbassadorLinkedinUrl(event.target.value)} placeholder="https://www.linkedin.com/in/your-name" disabled={!!ambassadorData.application && ambassadorData.application.status !== "pending"} /></label>
            <label className="campus-ambassador-agreement"><input type="checkbox" checked={ambassadorAgreement} onChange={(event) => setAmbassadorAgreement(event.target.checked)} required disabled={!!ambassadorData.application && ambassadorData.application.status !== "pending"} /><span>I agree to take responsibility for representing ZenV professionally and following the Campus Ambassador program guidelines.</span></label>
            {(!ambassadorData.application || ambassadorData.application.status === "pending") && <button className="campus-ambassador-submit" type="submit" disabled={ambassadorSaving || (!ambassadorData.application && !ambassadorData.cycle)}>{ambassadorSaving ? "Saving application..." : ambassadorData.application ? "Update Application" : ambassadorData.cycle ? "Submit Application" : "Applications Closed"}</button>}
          </section>
        </form>
      </>
    ) : null}
  </section>
          ) : activeDashboardPage === "My Submissions" ? (
  <section className="my-submissions-page">
    <div className="section-kicker">/ YOUR CONTRIBUTIONS</div>
    <div className="my-submissions-heading">
      <div><h1>My Submissions</h1><p>All contribution and referral activity linked to your account.</p></div>
      <button type="button" className="submissions-refresh-button" onClick={() => void loadMySubmissions()} disabled={mySubmissionsLoading}>
        {mySubmissionsLoading ? "Refreshing..." : "Refresh"}
      </button>
    </div>

    <div className="submissions-filters">
      <label>Type
        <select value={submissionTypeFilter} onChange={(event) => setSubmissionTypeFilter(event.target.value)}>
          <option value="all">All types</option>
          {submissionTypes.map((type) => <option key={type} value={type}>{type}</option>)}
        </select>
      </label>
      <label>Status
        <select value={submissionStatusFilter} onChange={(event) => setSubmissionStatusFilter(event.target.value)}>
          <option value="all">All statuses</option>
          {submissionStatuses.map(([status, label]) => <option key={status} value={status}>{label}</option>)}
        </select>
      </label>
      <span className="submissions-count">{visibleSubmissions.length} {visibleSubmissions.length === 1 ? "record" : "records"}</span>
    </div>

    {mySubmissionsLoading ? (
      <p className="submissions-message">Loading your submissions...</p>
    ) : mySubmissionsError ? (
      <div className="submissions-error" role="alert">
        <p>{mySubmissionsError}</p>
        <button type="button" onClick={() => void loadMySubmissions()}>Try again</button>
      </div>
    ) : visibleSubmissions.length === 0 ? (
      <div className="submissions-empty-state">
        <span aria-hidden="true">↗</span>
        <h2>{mySubmissions.length === 0 ? "Nothing here yet" : "No matching records"}</h2>
        <p>{mySubmissions.length === 0
          ? "Successful testimonials, LinkedIn contributions, Campus Ambassador applications, and referral activity will appear here."
          : "Change or clear the filters to see your other records."}</p>
        {mySubmissions.length > 0 && <button type="button" onClick={() => { setSubmissionTypeFilter("all"); setSubmissionStatusFilter("all"); }}>Clear filters</button>}
      </div>
    ) : (
      <div className="student-submission-list">
        {visibleSubmissions.map((submission) => (
          <article className="student-submission-card" key={submission.id}>
            <div className="student-submission-card-top">
              <span className="student-submission-type">{submission.type}</span>
              <span className={`student-submission-status status-${submission.status.replace(/[^a-z0-9]+/g, "-")}`}>
                {submission.statusLabel}
              </span>
            </div>
            <h2>{submission.title}</h2>
            {submission.description
              ? <p className="student-submission-description">{submission.description}</p>
              : submission.type === "LinkedIn Contribution" && <p className="student-submission-description">No description provided.</p>}
            {submission.url && <a className="student-submission-link" href={submission.url} target="_blank" rel="noreferrer">View submission <span aria-hidden="true">↗</span></a>}
            <div className="student-submission-meta">
              <span>Submitted {new Date(submission.submittedAt).toLocaleString()}</span>
              {submission.reviewedAt && <span>Reviewed {new Date(submission.reviewedAt).toLocaleString()}</span>}
            </div>
            {submission.adminNote && <div className="student-submission-note"><strong>Review note</strong><p>{submission.adminNote}</p></div>}
          </article>
        ))}
      </div>
    )}
  </section>

) : activeDashboardPage === "Referrals" ? (
  <section className="referrals-page">
    <div className="section-kicker">/ YOUR NETWORK</div>
    <h1>Referrals</h1>
    <p>Invite friends to discover the ZenV Student Pilot.</p>

    {referralLoading ? (
      <div className="referral-message">Loading your referral details...</div>
    ) : referralError ? (
      <div className="referral-error-panel" role="alert">
        <p>{referralError}</p>
        <button type="button" onClick={() => void loadReferrals()}>Try again</button>
      </div>
    ) : referralDetails ? (
      <>
        <article className="referral-code-card">
          <div>
            <span className="referral-eyebrow">MY REFERRAL CODE</span>
            <strong className="referral-code-value">{referralDetails.referralCode}</strong>
            <p>Share your code with a friend when they sign up.</p>
          </div>
          <div className="referral-code-actions">
            <button type="button" className="referral-copy-button" onClick={() => void copyReferralCode()}>Copy Code</button>
            <button type="button" className="referral-share-button" onClick={() => void shareReferralCode()}>Share</button>
          </div>
          {referralFeedback && <span className="referral-feedback" role="status">{referralFeedback}</span>}
        </article>

        <div className="referral-stat-grid" aria-label="Referral statistics">
          <article className="referral-stat-card"><span>Total referrals</span><strong>{referralDetails.statistics.total}</strong></article>
          <article className="referral-stat-card"><span>Verified referrals</span><strong>{referralDetails.statistics.verified}</strong></article>
          <article className="referral-stat-card"><span>Pending email verification</span><strong>{referralDetails.statistics.pendingVerification}</strong></article>
        </div>

        <article className="referral-history-card">
          <div className="referral-history-heading">
            <div><h2>Referral History</h2><p>Students who joined with your code.</p></div>
          </div>
          {referralDetails.referrals.length === 0 ? (
            <div className="referral-empty-state">
              <span aria-hidden="true">↗</span>
              <h3>Your network starts here</h3>
              <p>Copy your referral code or share it with friends. Their signups will appear here.</p>
            </div>
          ) : (
            <div className="referral-table-wrap">
              <table className="referral-table">
                <thead><tr><th>Student</th><th>Signup date</th><th>Email verification</th></tr></thead>
                <tbody>{referralDetails.referrals.map((referral, index) => (
                  <tr key={`${referral.signedUpAt}-${index}`}>
                    <td><span className="referral-student-avatar">{referral.name.trim().charAt(0).toUpperCase() || "S"}</span>{referral.name}</td>
                    <td>{new Date(referral.signedUpAt).toLocaleDateString()}</td>
                    <td><span className={`referral-status ${referral.status}`}>{referral.status === "verified" ? "Verified" : "Pending"}</span></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </article>
      </>
    ) : null}
  </section>

) : activeDashboardPage === "My Profile" ? (
  <section className="profile-page">
    <div className="section-kicker">/ STUDENT WORKSPACE</div>
    <h1>My Profile</h1>
    <p>{profileOverview ? "Your saved personal, academic and professional details." : "Build your student profile one step at a time."}</p>
    {profileError && <p className="profile-error" role="alert">{profileError}</p>}
    {!profileLoading && profilePhotoWidget}

    {profileLoading ? (
      <p className="profile-loading">Loading your profile...</p>
    ) : profileOverview ? (
      <div className="profile-overview">
        <article className="profile-hero">
          <div className="profile-hero-copy">
            <h2>{profile.name || "Student"}</h2>
            <p className="profile-headline">
              {[profile.degree, profile.branch, profile.college].filter(Boolean).join(" · ") || "ZenV Student"}
            </p>
            <p className="profile-location">
              {[profile.state, profile.country].filter(Boolean).join(", ") || "Location not added"}
            </p>
          </div>
          <button className="profile-edit-button" type="button" onClick={editProfile}>Edit Profile</button>
        </article>

        <div className="profile-overview-grid">
          <article className="profile-overview-card">
            <h3>Personal Details</h3>
            <dl className="profile-detail-list">
              <div><dt>Full name</dt><dd>{profile.name || "Not added"}</dd></div>
              <div><dt>Email address</dt><dd>{profile.email || "Not added"}</dd></div>
              <div><dt>Email verification</dt><dd>{profile.emailVerified ? "Verified" : "Not verified"}</dd></div>
              <div><dt>Phone number</dt><dd>{profile.phone || "Not added"}</dd></div>
              <div><dt>Profile photo</dt><dd>{profile.profileImageUrl ? "Added" : "Not added"}</dd></div>
              <div><dt>State</dt><dd>{profile.state || "Not added"}</dd></div>
              <div><dt>Country</dt><dd>{profile.country || "Not added"}</dd></div>
              <div><dt>Referral code</dt><dd>{profile.referralCode || "Not added"}</dd></div>
            </dl>
          </article>
          <article className="profile-overview-card">
            <h3>Academic Details</h3>
            <dl className="profile-detail-list">
              <div><dt>College</dt><dd>{profile.college || "Not added"}</dd></div>
              <div><dt>Branch</dt><dd>{profile.branch || "Not added"}</dd></div>
              <div><dt>Degree</dt><dd>{profile.degree || "Not added"}</dd></div>
              <div><dt>Current academic year</dt><dd>{profile.currentYear ? `Year ${profile.currentYear}` : "Not added"}</dd></div>
              <div><dt>Course duration</dt><dd>{profile.courseDurationYears ? `${profile.courseDurationYears} years` : "Not added"}</dd></div>
              <div><dt>Graduation year</dt><dd>{profile.graduationYear || "Not added"}</dd></div>
            </dl>
          </article>
          <article className="profile-overview-card profile-professional-card">
            <h3>Professional Details</h3>
            <div className="profile-social-links">
              {profile.linkedinUrl ? <a href={profile.linkedinUrl} target="_blank" rel="noreferrer"><span>LinkedIn profile</span><strong>{profile.linkedinUrl}</strong></a> : <div className="profile-detail-row"><span>LinkedIn profile</span><strong>Not added</strong></div>}
              {profile.githubUrl ? <a href={profile.githubUrl} target="_blank" rel="noreferrer"><span>GitHub profile</span><strong>{profile.githubUrl}</strong></a> : <div className="profile-detail-row"><span>GitHub profile</span><strong>Not added</strong></div>}
            </div>
            <h4>Skills</h4>
            <div className="profile-skill-tags">
              {profile.skills.split(/[,\n]/).map((skill) => skill.trim()).filter(Boolean).map((skill) => <span className="profile-skill-tag" key={skill}>{skill}</span>)}
              {!profile.skills.trim() && <span className="profile-empty">Not added</span>}
            </div>
          </article>
        </div>
      </div>
    ) : (
      <form className="profile-form" onSubmit={saveProfile}>
        <div className="profile-progress" aria-label={`Step ${profileStep + 1} of 3`}>
          <div className="profile-progress-heading"><span>Profile completion</span><strong>Step {profileStep + 1} of 3</strong></div>
          <div className="profile-progress-track"><span style={{ width: `${((profileStep + 1) / 3) * 100}%` }} /></div>
          <div className="profile-step-labels"><span className={profileStep === 0 ? "active" : ""}>Personal Details</span><span className={profileStep === 1 ? "active" : ""}>Academic Details</span><span className={profileStep === 2 ? "active" : ""}>Professional Details</span></div>
        </div>

        {profileStep === 0 && <div className="profile-section">
          <h3>Personal Details</h3>
          <div className="profile-field"><label htmlFor="profile-name">Full Name</label><input id="profile-name" value={profile.name} onChange={(event) => setProfile({ ...profile, name: event.target.value })} autoComplete="name" required /></div>
          <div className="profile-field"><label htmlFor="profile-email">Email Address</label><input id="profile-email" type="email" value={profile.email} readOnly /></div>
          <div className="profile-field"><label htmlFor="profile-phone">Phone Number</label><input id="profile-phone" type="tel" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} placeholder="Enter phone number" /></div>
          <div className="profile-field"><label htmlFor="profile-country">Country</label><input id="profile-country" value={profile.country} onChange={(event) => setProfile({ ...profile, country: event.target.value })} placeholder="Enter country" /></div>
          <div className="profile-field"><label htmlFor="profile-state">State</label><input id="profile-state" value={profile.state} onChange={(event) => setProfile({ ...profile, state: event.target.value })} placeholder="Enter state" /></div>
        </div>}

        {profileStep === 1 && <div className="profile-section">
          <h3>Academic Details</h3>
          <div className="profile-field"><label htmlFor="profile-college">College</label><input id="profile-college" value={profile.college} onChange={(event) => setProfile({ ...profile, college: event.target.value })} placeholder="Enter college name" /></div>
          <div className="profile-field"><label htmlFor="profile-branch">Branch</label><input id="profile-branch" value={profile.branch} onChange={(event) => setProfile({ ...profile, branch: event.target.value })} placeholder="e.g. CSE, ECE" /></div>
          <div className="profile-field"><label htmlFor="profile-degree">Degree</label><input id="profile-degree" value={profile.degree} onChange={(event) => setProfile({ ...profile, degree: event.target.value })} placeholder="e.g. B.Tech" /></div>
          <div className="profile-field"><label htmlFor="profile-year">Current Year</label><input id="profile-year" type="number" min="1" max="10" value={profile.currentYear} onChange={(event) => setProfile({ ...profile, currentYear: event.target.value })} placeholder="e.g. 3" /></div>
          <div className="profile-field"><label htmlFor="profile-duration">Course Duration (years)</label><input id="profile-duration" type="number" min="2" max="10" value={profile.courseDurationYears} onChange={(event) => setProfile({ ...profile, courseDurationYears: event.target.value })} placeholder="e.g. 4" /></div>
          <div className="profile-field"><label htmlFor="profile-graduation">Graduation Year</label><input id="profile-graduation" type="number" min="2020" max="2100" value={profile.graduationYear} onChange={(event) => setProfile({ ...profile, graduationYear: event.target.value })} placeholder="e.g. 2028" /></div>
        </div>}

        {profileStep === 2 && <div className="profile-section">
          <h3>Professional Details</h3>
          <div className="profile-field"><label htmlFor="profile-linkedin">LinkedIn Profile URL</label><input id="profile-linkedin" type="url" value={profile.linkedinUrl} onChange={(event) => setProfile({ ...profile, linkedinUrl: event.target.value })} placeholder="https://linkedin.com/in/..." /></div>
          <div className="profile-field"><label htmlFor="profile-github">GitHub Profile URL</label><input id="profile-github" type="url" value={profile.githubUrl} onChange={(event) => setProfile({ ...profile, githubUrl: event.target.value })} placeholder="https://github.com/..." /></div>
          <div className="profile-field profile-field-wide"><label htmlFor="profile-skills">Skills</label><textarea id="profile-skills" value={profile.skills} onChange={(event) => setProfile({ ...profile, skills: event.target.value })} placeholder="Enter your skills, separated by commas" /></div>
        </div>}

        <div className="profile-form-actions">
          <button className="profile-secondary-button" type="button" onClick={() => { setProfileError(""); setProfileStep((step) => Math.max(step - 1, 0)); }} disabled={profileStep === 0 || profileSaving}>Previous</button>
          {profileStep < 2 ? <button className="profile-primary-button" type="button" onClick={goToNextProfileStep}>Next</button> : <button className="profile-primary-button" type="submit" disabled={profileSaving}>{profileSaving ? "Saving..." : "Save Profile"}</button>}
        </div>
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
        {quickActionsOpen && <div className="mobile-quick-backdrop" onClick={() => setQuickActionsOpen(false)}>
          <div className="mobile-quick-action-menu" id="mobile-quick-action-menu" role="menu" aria-label="Quick actions" onClick={(event) => event.stopPropagation()}>
            {mobileQuickActions.map((action, index) => <button type="button" role="menuitem" key={action.title} onClick={() => selectDashboardPage(action.page)}><span aria-hidden="true">{["✎", "✦", "↗", "♧"][index]}</span>{action.title}</button>)}
          </div>
        </div>}
        <button className={`mobile-quick-action-toggle ${quickActionsOpen ? "is-open" : ""}`} type="button" aria-label={quickActionsOpen ? "Close quick actions" : "Open quick actions"} aria-expanded={quickActionsOpen} aria-controls="mobile-quick-action-menu" onClick={() => setQuickActionsOpen((open) => !open)}><span aria-hidden="true">{quickActionsOpen ? "×" : "+"}</span></button>
      </main>
    );
  }


  return (
    <main className="public-landing">
      <nav className="navbar">
        <a className="brand" href="#home" onClick={closeMenu} aria-label={PROJECT_TITLE}>
          <img src="/zenv-logo.jpg" alt="ZenV" /><span>{PROJECT_TITLE}</span>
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
                backgroundImage: `linear-gradient(180deg, rgba(23, 37, 84, .08) 12%, rgba(23, 37, 84, .88) 100%), url(${item.image})`,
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
        <a className="brand footer-brand" href="#home" aria-label={PROJECT_TITLE}>
          <img src="/zenv-logo.jpg" alt="ZenV" /><span>{PROJECT_TITLE}</span>
        </a>

        <p>A community built through student contributions.</p>

        <div className="footer-links">
          <a href="#about">About</a>
          <a href="#experiences">Experiences</a>
          <a href="/?page=community">Community Feed</a>
          <a href="/?page=ambassadors">Campus Ambassadors</a>
          <a href="/?page=ambassador-admin">Program Admin</a>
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
                <img src="/zenv-logo.jpg" alt="ZenV" /><span>{PROJECT_TITLE}</span>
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
                    <label htmlFor="signup-referral">Referral Code (Optional)</label>
<input
  id="signup-referral"
  type="text"
  placeholder="Enter referral code"
  value={signupData.referralCode}
  onChange={(event) =>
    updateSignup("referralCode", event.target.value.toUpperCase())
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

                  <ZenVGoogleLoginButton
                    onSuccess={(response) => {
                      if (response.credential) {
                        void loginWithGoogle(response.credential);
                      } else {
                        setAuthError("Google did not return a credential.");
                      }
                    }}
                    onError={() => {
                      setAuthError("Google sign-in failed. Please try again.");
                    }}
                  />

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

{authScreen === "profile" && (
  <>
    <div className="auth-progress">STEP {profileStep + 1} OF 3 · OPTIONAL</div>

    <h2>
      {profileStep === 0 ? "Personal" : profileStep === 1 ? "Academic" : "Professional"}
      <br />
      <span>details.</span>
    </h2>

    <p>
      {profileStep === 0
        ? "Start with your contact and location details."
        : profileStep === 1
          ? "Add your current education details."
          : "Share your professional links and skills."}
      {" "}You can skip profile completion and finish it later from your dashboard.
    </p>

    <div className="onboarding-progress-track" aria-hidden="true">
      <span style={{ width: `${((profileStep + 1) / 3) * 100}%` }} />
    </div>

    <form className="onboarding-profile-form" onSubmit={profileStep === 2 ? saveOnboardingProfile : (event) => { event.preventDefault(); goToNextProfileStep(); }}>
      {profileStep === 0 && <div className="onboarding-step-fields">
        <label htmlFor="onboarding-phone">Phone number</label>
        <input id="onboarding-phone" type="tel" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} placeholder="Enter phone number" />
        <label htmlFor="onboarding-country">Country</label>
        <input id="onboarding-country" value={profile.country} onChange={(event) => setProfile({ ...profile, country: event.target.value })} placeholder="Enter country" />
        <label htmlFor="onboarding-state">State</label>
        <input id="onboarding-state" value={profile.state} onChange={(event) => setProfile({ ...profile, state: event.target.value })} placeholder="Enter state" />
      </div>}

      {profileStep === 1 && <div className="onboarding-step-fields">
        <label htmlFor="onboarding-college">College</label>
        <input id="onboarding-college" value={profile.college} onChange={(event) => setProfile({ ...profile, college: event.target.value })} placeholder="Enter college name" />
        <label htmlFor="onboarding-branch">Branch</label>
        <input id="onboarding-branch" value={profile.branch} onChange={(event) => setProfile({ ...profile, branch: event.target.value })} placeholder="e.g. CSE, ECE" />
        <label htmlFor="onboarding-degree">Degree</label>
        <input id="onboarding-degree" value={profile.degree} onChange={(event) => setProfile({ ...profile, degree: event.target.value })} placeholder="e.g. B.Tech" />
        <label htmlFor="onboarding-year">Current year</label>
        <input id="onboarding-year" type="number" min="1" max="10" value={profile.currentYear} onChange={(event) => setProfile({ ...profile, currentYear: event.target.value })} placeholder="e.g. 3" />
        <label htmlFor="onboarding-duration">Course duration (years)</label>
        <input id="onboarding-duration" type="number" min="2" max="10" value={profile.courseDurationYears} onChange={(event) => setProfile({ ...profile, courseDurationYears: event.target.value })} placeholder="e.g. 4" />
        <label htmlFor="onboarding-graduation">Graduation year</label>
        <input id="onboarding-graduation" type="number" min="2020" max="2100" value={profile.graduationYear} onChange={(event) => setProfile({ ...profile, graduationYear: event.target.value })} placeholder="e.g. 2028" />
      </div>}

      {profileStep === 2 && <div className="onboarding-step-fields">
        <label htmlFor="onboarding-linkedin">LinkedIn profile URL</label>
        <input id="onboarding-linkedin" type="url" value={profile.linkedinUrl} onChange={(event) => setProfile({ ...profile, linkedinUrl: event.target.value })} placeholder="https://linkedin.com/in/..." />
        <label htmlFor="onboarding-github">GitHub profile URL</label>
        <input id="onboarding-github" type="url" value={profile.githubUrl} onChange={(event) => setProfile({ ...profile, githubUrl: event.target.value })} placeholder="https://github.com/..." />
        <label htmlFor="onboarding-skills">Skills</label>
        <textarea id="onboarding-skills" value={profile.skills} onChange={(event) => setProfile({ ...profile, skills: event.target.value })} placeholder="Enter your skills, separated by commas" rows={3} />
      </div>}

      {profileError && (
        <p className="auth-feedback auth-error" role="alert">
          {profileError}
        </p>
      )}

      <div className="onboarding-step-actions">
        {profileStep > 0 && <button className="auth-back onboarding-previous" type="button" onClick={() => { setProfileError(""); setProfileStep((step) => Math.max(step - 1, 0)); }} disabled={profileSaving}>Previous</button>}
        {profileStep < 2
          ? <button className="auth-submit" type="submit">Next</button>
          : <button className="auth-submit" type="submit" disabled={profileSaving}>{profileSaving ? "Saving profile..." : "Save and Continue"}</button>}
      </div>
    </form>

    <button
      className="auth-back"
      type="button"
      onClick={skipProfileSetup}
      disabled={profileSaving}
    >
      Skip for now — go to dashboard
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

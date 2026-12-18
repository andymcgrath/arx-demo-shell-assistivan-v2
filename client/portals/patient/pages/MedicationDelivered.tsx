import { useState } from "react";
import { ArrowRight, Play, X, Calendar, MapPin, Phone } from "lucide-react";
import { useNavigate } from "@/lib/portalRouter";
import { useChatContext } from "@/portals/patient/components/ChatContext";
import ProgramLogo from "@/portals/patient/components/brand/ProgramLogo";
import PrescriptionsSection from "@/portals/patient/components/home/PrescriptionsSection";
import { PROGRAM } from "@/portals/patient/config/branding";
import { usePersonaState, useWorkflowDispatch } from "@/engine/WorkflowProvider";
import AdherenceSection from "@/portals/patient/components/home/AdherenceSection";
import { useFreeDrug } from "@/hooks/useFreeDrug";
import { KEANU_SITE_OF_CARE_FACTS } from "@/engine/WorkflowEngine";
import { scenarioFacts } from "@/workflows/scenarioFacts";
const DELIVERY_DATE = "May 30, 10:00 AM";

// Admin-configured (Branding Admin → Education Video). Absent/blank
// embedUrl hides the whole card — see the `educationVideo &&` guard below.
const educationVideo = (PROGRAM as { educationVideo?: { title: string; description: string; thumbnail: string; embedUrl: string } }).educationVideo;
const hasEducationVideo = Boolean(educationVideo?.embedUrl);

function formatInfusionDate(iso: string | null): string {
  if (!iso) return "your scheduled date";
  return new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

export default function MedicationDelivered() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();
  const { openChat } = useChatContext();
  const { workflowData } = usePersonaState('patient');
  const isWideFlow = scenarioFacts(workflowData.flowType).isWideFlow;
  const [showPfVideo, setShowPfVideo] = useState(false);
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  // Standard (fax) only: "Review guide" opens the first-dose guide, and the case records that the patient looked.
  const isStandardFaxPa = scenarioFacts(workflowData.flowType).isStandardFaxPa;
  const reviewGuide = () => {
    if (!isStandardFaxPa) return;
    dispatch("VIEW_FIRST_DOSE_EDUCATION", { portal: "patient" });
    if (hasEducationVideo) setShowPfVideo(true);
    else setShowGuide(true);
  };

  // iAssist_PAP (WF5) only — this flow's terminal state (see
  // derivePatientRoute in WorkflowEngine.ts) dispatches to a site of care
  // instead of shipping medication, so it gets its own info card here
  // instead of the Arrived card below. Previously lived as a "Hero Card"
  // rich-message attachment on AppointmentConfirmation.tsx's SMS screen —
  // moved here since it's ongoing appointment info the patient should be
  // able to come back to, not part of a one-time text message.
  const freeDrug = useFreeDrug();
  const noun = freeDrug ? 'Injection' : 'Infusion';
  const isIAssistPap = scenarioFacts(workflowData.flowType).isIassistAppeal || freeDrug;
  const hasInfusionAppointment = isIAssistPap && workflowData.infusionDate !== null;

  // CoA_Coverage Scenario 1 only (pharmacy covered, medical not) — this is the
  // same condition as crm/components/TriageDetail.tsx's coverageRetailPick. The Rx never
  // ships to the patient at all in this outcome — it's picked up at
  // whichever network pharmacy the patient chose on
  // NetworkPharmacySelection.tsx (see workflows/coassist/'s header comment) — so the
  // generic "Your medication has arrived!" card below (written for a home
  // delivery) doesn't describe what actually happened here. This flow's own
  // terminal screen instead focuses on getting the patient set up with the
  // Dexcom G7 sensor itself, not on a package that was never shipped to
  // them.
  const isCoverageNetworkPharmacyFlow =
    scenarioFacts(workflowData.flowType).isCoverageScenario &&
    workflowData.pharmacyBenefitStatus === 'covered' &&
    workflowData.medicalBenefitStatus !== 'covered';
  const drugName = PROGRAM.drugDisplayName || PROGRAM.name;
  // Free drug: the CRM agent triages the Rx after the patient confirms the date. Until then the patient waits on the shipment.
  const facility = KEANU_SITE_OF_CARE_FACTS.facilityName;
  const sentToFacility = freeDrug && workflowData.dispatchStatus !== "pending_selection" && workflowData.dispatchStatus !== "none";

  return (
    <main className="flex-grow pt-5 pb-8 relative">
        <div className="max-w-lg mx-auto px-4 space-y-5">

          {/* Infusion Appointment card — see hasInfusionAppointment above. */}
          {hasInfusionAppointment && (
            <div className="bg-arx-white rounded-2xl shadow-sm border border-arx-borders overflow-hidden">
              <div className="bg-arx-primary px-4 py-3 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-arx-on-primary" />
                <span className="text-sm font-semibold text-arx-on-primary">{noun} Appointment</span>
              </div>
              <div className="p-5 space-y-3">
                <div>
                  <p className="text-base font-bold text-arx-slate">{formatInfusionDate(workflowData.infusionDate)}</p>
                  <p className="text-xs text-arx-body-copy">{noun} visit</p>
                </div>

                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-arx-link flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-arx-slate">{KEANU_SITE_OF_CARE_FACTS.facilityName}</p>
                    <p className="text-xs text-arx-body-copy">
                      {KEANU_SITE_OF_CARE_FACTS.address}, {KEANU_SITE_OF_CARE_FACTS.city}, {KEANU_SITE_OF_CARE_FACTS.state} {KEANU_SITE_OF_CARE_FACTS.zip}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2">
                  <Phone className="w-4 h-4 text-arx-link flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-arx-slate">{KEANU_SITE_OF_CARE_FACTS.contactName}</p>
                    <p className="text-xs text-arx-body-copy">{KEANU_SITE_OF_CARE_FACTS.contactPhone}</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Arrived card */}
          <div className="bg-arx-white rounded-2xl shadow-sm p-5 border border-arx-borders">
            <div className="flex items-center justify-between mb-4">
              <ProgramLogo variant="colors" />
              <span className="text-xs text-arx-body-copy">{DELIVERY_DATE}</span>
            </div>

            <div className="flex items-start justify-between gap-3 mb-3">
              <h2 className="text-xl font-bold leading-snug text-arx-slate">
                {isCoverageNetworkPharmacyFlow
                  ? `Your ${drugName} has been sent to the pharmacy.`
                  : freeDrug
                  ? sentToFacility ? `Your ${drugName} is on its way to ${facility}` : "Your appointment is confirmed"
                  : "Your medication has arrived!"}
              </h2>
              <div className="flex-shrink-0 w-11 h-11 rounded-xl flex items-center justify-center bg-arx-sky">
                <span className="text-xl">{isCoverageNetworkPharmacyFlow ? "📍" : freeDrug && !sentToFacility ? "📅" : "🚚"}</span>
              </div>
            </div>

            {isCoverageNetworkPharmacyFlow ? (
              <>
                <p className="text-sm leading-relaxed mb-5 text-arx-body-copy">
                  Before you start, review the step-by-step guide to learn how to insert your sensor and get connected.
                </p>
              </>
            ) : freeDrug ? (
              <p className="text-sm leading-relaxed mb-5 text-arx-body-copy">
                {sentToFacility
                  ? `Your care team triaged your prescription and it is shipping to ${facility}. It will be there for your appointment. Nothing else is needed from you.`
                  : `We'll let you know as soon as your ${drugName} ships to ${facility}.`}
              </p>
            ) : (
              <>
                <p className="text-sm leading-relaxed mb-2 text-arx-body-copy">It's time to get ready for your first dose.</p>
                <p className="text-sm leading-relaxed mb-5 text-arx-body-copy">
                  Before starting, review the step-by-step guide to learn how to store, prepare, and take {drugName} safely.
                </p>
              </>
            )}

            <button onClick={reviewGuide} className="w-full bg-arx-action text-arx-on-action font-semibold py-3.5 rounded-lg flex items-center justify-center gap-2 mb-3 hover:bg-arx-action-hover transition-colors">
              <span>Review guide</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={openChat}
              className="w-full font-semibold py-3.5 rounded-lg flex items-center justify-center gap-2 border-2 border-arx-primary text-arx-link hover:bg-arx-sky/30 transition-colors"
            >
              <span>Have questions? Start a chat</span>
            </button>
          </div>

          {/* Education video — hidden entirely when no video is configured
              in Branding Admin (Program → Education Video). */}
          {hasEducationVideo && (
            <section>
              <div className="flex items-center gap-2 mb-3">
                <span className="w-2 h-2 rounded-full bg-arx-primary inline-block" />
                <h3 className="font-semibold text-sm text-arx-link">Education video</h3>
              </div>

              <button
                onClick={() => setShowPfVideo(true)}
                className="w-full bg-arx-white rounded-2xl shadow-sm border border-arx-borders overflow-hidden text-left group"
              >
                <div className="relative w-full h-40 bg-arx-slate/10">
                  {educationVideo!.thumbnail && !thumbnailFailed && (
                    <img
                      src={educationVideo!.thumbnail}
                      alt={educationVideo!.title}
                      className="w-full h-40 object-cover"
                      onError={() => {
                        // Surface broken thumbnail URLs (e.g. a gated/expired
                        // vendor link saved via Admin) instead of silently
                        // hiding the image and leaving only the gray
                        // placeholder — that made this bug invisible.
                        console.warn(
                          `[MedicationDelivered] Education video thumbnail failed to load: ${educationVideo!.thumbnail}`
                        );
                        setThumbnailFailed(true);
                      }}
                    />
                  )}
                  <div className="absolute inset-0 flex items-center justify-center bg-arx-black/20 group-hover:bg-arx-black/30 transition-colors">
                    <div className="w-14 h-14 rounded-full bg-arx-white/90 flex items-center justify-center shadow-md">
                      <Play className="w-6 h-6 text-arx-link fill-arx-primary" />
                    </div>
                  </div>
                </div>
                <div className="p-5">
                  <h4 className="text-lg font-bold mb-2 text-arx-slate">
                    {educationVideo!.title}
                  </h4>
                  {educationVideo!.description && (
                    <p className="text-sm leading-relaxed text-arx-body-copy">
                      {educationVideo!.description}
                    </p>
                  )}
                </div>
              </button>
            </section>
          )}

          {/* Standard (fax) only: the patient's steps after delivery, and the re-verification placeholder. */}
          {isStandardFaxPa && <AdherenceSection onFirstDose={reviewGuide} />}

          {/* Prescriptions section */}
          <PrescriptionsSection status="Review prescribing information" opensTracker={false} />

          {/* Suggested section */}
          <section>
            <div className="flex items-center gap-2 mb-3">
              <span className="w-2 h-2 rounded-full bg-arx-primary inline-block" />
              <h3 className="font-semibold text-sm text-arx-link">Suggested for you</h3>
            </div>

            <div className="bg-arx-white rounded-2xl shadow-sm border border-arx-borders overflow-hidden">
              <img
                src="https://images.pexels.com/photos/7176319/pexels-photo-7176319.jpeg?auto=compress&cs=tinysrgb&w=600"
                alt="Patient and doctor"
                className="w-full h-40 object-cover"
              />
              <div className="p-5">
                <h4 className="text-lg font-bold mb-2 text-arx-slate">What makes {drugName} different?</h4>
                <p className="text-sm leading-relaxed mb-4 text-arx-body-copy">
                  We know everybody has a unique journey and experience — but sometimes it helps to hear from someone like you.
                </p>
                <button
                  onClick={() => navigate("/")}
                  className="flex items-center gap-2 font-semibold text-sm text-arx-link hover:text-arx-primary-80 transition-colors"
                >
                  Learn more <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>

        </div>

        {/*
         * Rendered inline (no portal) so it stays inside this page instead of
         * escaping to document.body. `absolute inset-0` resolves against this
         * `<main>` (`relative` above) rather than assuming a specific
         * ancestor is positioned — WF1-4 render this inside the iPhone
         * mockup (`.i17pro__screen`, itself positioned) while WF5 renders it
         * in the plain wide web panel with no such wrapper.
         */}
        {showGuide && (
          <div className="absolute inset-0 bg-arx-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowGuide(false)}>
            <div className="bg-arx-white rounded-2xl overflow-hidden w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-arx-borders">
                <span className="text-sm font-semibold text-arx-slate">Your first dose</span>
                <button onClick={() => setShowGuide(false)} className="text-arx-body-copy hover:text-arx-slate" aria-label="Close guide">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="aspect-video bg-arx-slate flex flex-col items-center justify-center gap-2 text-arx-on-primary">
                <Play className="w-10 h-10" />
                <p className="text-xs">Sample first-dose video (placeholder)</p>
              </div>
            </div>
          </div>
        )}
        {showPfVideo && hasEducationVideo && (
          <div
            className="absolute inset-0 bg-arx-black/70 flex items-center justify-center z-50 p-4"
            onClick={() => setShowPfVideo(false)}
          >
            <div
              className={`bg-arx-white rounded-2xl overflow-hidden w-full ${isWideFlow ? "max-w-[500px]" : "max-w-sm"}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-arx-borders">
                <span className="text-sm font-semibold text-arx-slate">{educationVideo!.title}</span>
                <button
                  onClick={() => setShowPfVideo(false)}
                  className="text-arx-body-copy hover:text-arx-slate"
                  aria-label="Close video"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="aspect-video bg-arx-black">
                <iframe
                  src={`${educationVideo!.embedUrl}${educationVideo!.embedUrl.includes("?") ? "&" : "?"}autoplay=1`}
                  className="w-full h-full"
                  frameBorder="0"
                  allow="autoplay; fullscreen; picture-in-picture"
                  title={educationVideo!.title}
                />
              </div>
            </div>
          </div>
        )}
    </main>
  );
}

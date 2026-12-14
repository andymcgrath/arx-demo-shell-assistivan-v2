import { useState, useEffect } from "react";
import { useNavigate } from "@/lib/portalRouter";
import { usePatientStore } from "@/store/patientStore";
import { useWorkflowDispatch, usePersonaState } from "@/engine/WorkflowProvider";
import { ArrowLeft } from "lucide-react";
import OtpBoxes from "@/portals/patient/skins/patient/OtpBoxes";
import { ENROLLMENT_CODE, lastFourDigits, pharmacyPhone } from "@/portals/patient/lib/enrollmentCode";

/**
 * The first enrollment code screen (Full view). The code goes to the number on file, so there is no phone-number step
 * before it. The subheading shows only the last four digits of that number.
 */
export default function OTPVerification() {
  const navigate = useNavigate();
  const dispatch = useWorkflowDispatch();
  const phone = usePatientStore((s) => s.phone);
  const { workflowData } = usePersonaState("patient");
  const lastFour = lastFourDigits(phone);
  const supportPhone = pharmacyPhone(workflowData.selectedPharmacy);

  const [error, setError] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  const handleSubmit = (code: string) => {
    if (code === ENROLLMENT_CODE) {
      setError("");
      dispatch("VERIFY_OTP", { portal: "patient" });
      navigate("/confirm-details");
    } else {
      setError("That code didn't match. Please try again or request a new one.");
      setResetSignal((n) => n + 1);
    }
  };

  // Demo action only: re-shows the code prompt. It sends no event.
  const handleResendCode = () => {
    setError("");
    setResendCooldown(30);
    setResetSignal((n) => n + 1);
  };

  return (
    <div className="bg-arx-neutral-100 px-4 py-4 flex items-center justify-center">
      <div className="w-full max-w-sm">
        <button
          onClick={() => navigate("/sms-message")}
          aria-label="Go back"
          className="text-arx-slate/60 hover:text-arx-slate transition-colors mb-4 -ml-1 p-1"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <h1 className="text-3xl font-bold text-arx-slate text-center mb-2">Enter your verification code</h1>

        <p className="text-lg text-arx-body-copy text-center mb-8">
          {lastFour
            ? `We sent an 8-digit verification code by text to the number ending in ${lastFour}.`
            : "We sent an 8-digit verification code by text to the number we have on file."}
        </p>

        <div className="mb-6">
          <OtpBoxes length={8} correctCode={ENROLLMENT_CODE} onSubmit={handleSubmit} resetSignal={resetSignal} />
        </div>

        {error && <p className="text-xs text-arx-errors text-center mb-4 leading-relaxed">{error}</p>}

        <div className="text-center mb-6">
          <button
            onClick={handleResendCode}
            disabled={resendCooldown > 0}
            className="text-arx-links hover:underline font-medium text-sm disabled:text-arx-inactive disabled:cursor-not-allowed transition-colors"
          >
            {resendCooldown > 0 ? `Resend code in ${resendCooldown}s` : "Resend code"}
          </button>
        </div>

        <p className="text-xs text-arx-inactive text-center border-t border-arx-borders pt-6">
          Wrong number? Call us at{" "}
          <a href={`tel:${supportPhone.replace(/[^\d+]/g, "")}`} className="text-arx-links hover:underline font-medium">
            {supportPhone}
          </a>
        </p>
      </div>
    </div>
  );
}

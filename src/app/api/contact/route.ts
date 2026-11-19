import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { sendContactMessageEmail } from "@/lib/email-templates";
import { getLogger } from "@/lib/logger";
import { writeAuditLog } from "@/lib/audit-log";
import { getRequestMetadataFromHeaders } from "@/lib/request-context";

const log = getLogger("api-contact");

const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.email(),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(5000),
});

export async function POST(request: Request) {
  const requestMetadata = getRequestMetadataFromHeaders(request.headers);
  const destination = process.env.CONTACT_FORM_DESTINATION_EMAIL;

  if (!destination) {
    log.error("CONTACT_FORM_DESTINATION_EMAIL is not configured");
    return NextResponse.json({ success: false, message: "Contact form is not available right now." }, { status: 500 });
  }

  const parsed = contactSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, message: "Please check your details and try again." },
      { status: 400 }
    );
  }

  const { name, email, subject, message } = parsed.data;

  try {
    await sendContactMessageEmail({ email: destination }, { email, name }, { name, email, subject, message });
  } catch (error) {
    log.error({ err: error }, "Failed to send contact form email");
    return NextResponse.json(
      { success: false, message: "Unable to send your message right now. Please try again shortly." },
      { status: 502 }
    );
  }

  await writeAuditLog({
    event: "contact_form_submitted",
    category: "system",
    level: "info",
    actorEmail: email,
    ipAddress: requestMetadata.ipAddress,
    userAgent: requestMetadata.userAgent,
    requestId: requestMetadata.requestId,
    metadata: { subject },
  });

  return NextResponse.json({ success: true });
}


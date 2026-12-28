import type { BookingStatus } from "@/types";

/** Booking states in words, shared by server pages and client components. */
export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = { pending: "Request", accepted: "Confirmed", completed: "Completed", declined: "Declined", cancelled: "Cancelled" };

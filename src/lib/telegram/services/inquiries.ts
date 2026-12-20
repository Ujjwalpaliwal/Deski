import mongoose from "mongoose";
import { decryptTrackingToken } from "@/lib/crypto";
import { Inquiry, Proposal } from "@/lib/models";

export const INQUIRY_PAGE_SIZE = 5;

export type InquiryRow = {
  id: string;
  status: string;
  clientName?: string;
  companyName?: string;
  description: string;
  createdAt?: Date;
};

export type InquiryDetail = {
  id: string;
  status: string;
  clientName?: string;
  clientEmail?: string;
  companyName?: string;
  projectDescription: string;
  projectCategory?: string;
  budget?: string;
  expectedDeadline?: string;
  preferredTechnology?: string;
  createdAt?: Date;
  updatedAt?: Date;
  trackingPath: string | null;
  proposals: { id: string; version: number; status: string; title: string }[];
};

export async function listInquiries(pageInput: number): Promise<{
  rows: InquiryRow[];
  page: number;
  totalPages: number;
  total: number;
}> {
  const total = await Inquiry.countDocuments({});
  const totalPages = Math.max(1, Math.ceil(total / INQUIRY_PAGE_SIZE));
  const page = Math.min(Math.max(1, Math.trunc(pageInput) || 1), totalPages);
  const rows = await Inquiry.find({})
    .sort({ createdAt: -1 })
    .skip((page - 1) * INQUIRY_PAGE_SIZE)
    .limit(INQUIRY_PAGE_SIZE)
    .select("_id status clientName companyName projectDescription createdAt")
    .lean() as unknown as {
      _id: unknown;
      status?: string;
      clientName?: string;
      companyName?: string;
      projectDescription?: string;
      createdAt?: Date;
    }[];

  return {
    rows: rows.map((row) => ({
      id: String(row._id),
      status: row.status || "submitted",
      clientName: row.clientName,
      companyName: row.companyName,
      description: row.projectDescription || "",
      createdAt: row.createdAt,
    })),
    page,
    totalPages,
    total,
  };
}

export async function getInquiryDetail(inquiryId: string): Promise<InquiryDetail | null> {
  if (!mongoose.Types.ObjectId.isValid(inquiryId)) return null;
  const inquiry = await Inquiry.findById(inquiryId).lean() as {
    _id: unknown;
    status?: string;
    clientName?: string;
    clientEmail?: string;
    companyName?: string;
    projectDescription?: string;
    projectCategory?: string;
    budget?: string;
    expectedDeadline?: string;
    preferredTechnology?: string;
    trackingTokenCipher?: string;
    createdAt?: Date;
    updatedAt?: Date;
  } | null;
  if (!inquiry) return null;

  const proposals = await Proposal.find({ inquiryId: inquiry._id })
    .sort({ version: -1 })
    .select("_id version publicationStatus structuredContent.projectTitle")
    .lean() as unknown as {
      _id: unknown;
      version?: number;
      publicationStatus?: string;
      structuredContent?: { projectTitle?: string };
    }[];

  const token = decryptTrackingToken(inquiry.trackingTokenCipher);

  return {
    id: String(inquiry._id),
    status: inquiry.status || "submitted",
    clientName: inquiry.clientName,
    clientEmail: inquiry.clientEmail,
    companyName: inquiry.companyName,
    projectDescription: inquiry.projectDescription || "",
    projectCategory: inquiry.projectCategory,
    budget: inquiry.budget,
    expectedDeadline: inquiry.expectedDeadline,
    preferredTechnology: inquiry.preferredTechnology,
    createdAt: inquiry.createdAt,
    updatedAt: inquiry.updatedAt,
    trackingPath: token ? `/track/${token}` : null,
    proposals: proposals.map((item) => ({
      id: String(item._id),
      version: item.version || 1,
      status: item.publicationStatus || "draft",
      title: item.structuredContent?.projectTitle || "Proposal",
    })),
  };
}

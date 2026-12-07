import api from "./api";

export async function getRecruiterJobs() {
  const res = await api.get("/recruiter/jobs");
  return res.data;
}

export async function postRecruiterJob(payload) {
  const res = await api.post("/recruiter/jobs", payload);
  return res.data;
}

export async function updateApplicantStatus(applicationId, status) {
  const res = await api.patch(`/recruiter/applications/${applicationId}/status`, {
    status,
  });
  return res.data;
}

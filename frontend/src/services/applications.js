import api from "./api";

export async function getApplications({ status } = {}) {
  const params = {};
  if (status && status !== "ALL") params.status = status;
  const res = await api.get("/applications", { params });
  return res.data;
}

export async function trackOrApply(payload) {
  const res = await api.post("/applications", payload);
  return res.data;
}

export async function updateApplication(id, updates) {
  const res = await api.patch(`/applications/${id}`, updates);
  return res.data;
}

export async function deleteApplication(id) {
  const res = await api.delete(`/applications/${id}`);
  return res.data;
}

export async function generateCoverPitch(payload) {
  const res = await api.post("/applications/pitch", payload);
  return res.data;
}

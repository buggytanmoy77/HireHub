import { Link } from "react-router-dom";

export default function InfoPage({ title, subtitle, sections = [] }) {
  return (
    <div className="shell page-pad">
      <div className="page-head">
        <h1>{title}</h1>
        {subtitle && <p className="lede">{subtitle}</p>}
      </div>

      <div className="panel" style={{ display: "grid", gap: "20px", maxWidth: "78ch" }}>
        {sections.map((section) => (
          <section key={section.heading}>
            <h2 style={{ fontSize: "1.18rem", marginBottom: "8px" }}>{section.heading}</h2>
            <p className="muted" style={{ margin: 0, lineHeight: 1.65 }}>{section.body}</p>
          </section>
        ))}

        <div style={{ paddingTop: "8px" }}>
          <Link to="/" className="btn btn-primary btn-sm">Back to HireHub</Link>
        </div>
      </div>
    </div>
  );
}

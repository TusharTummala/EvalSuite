/*
 =============================================================================
 OpenAPI Specification
 =============================================================================

 Generates the OpenAPI 3.0.3 specification for the EvalSuite REST API from
 a centralized route table.

 Responsibilities:
   - Maintain the API route metadata, including methods, paths, tags, and access levels.
   - Generate OpenAPI path parameters and operation definitions.
   - Document standard HTTP responses and request body schemas.
   - Configure cookie-based authentication for protected endpoints.
   - Expose API metadata, server configuration, and security schemes.
   - Verify that the generated specification includes registered routes.

 =============================================================================
*/

use serde_json::{json, Map, Value};

/*
 Defines the API route table.

 Each entry contains the HTTP method, route path, documentation tag,
 access requirement, and operation summary.
*/
pub const ROUTES: &[(&str, &str, &str, &str, &str)] = &[
    ("get", "/health", "System", "public", "Health check"),
    // Auth
    ("post", "/auth/register", "Auth", "public", "Register a student account and sign in"),
    ("post", "/auth/login", "Auth", "public", "Sign in (admin or student); sets the session cookie"),
    ("post", "/auth/logout", "Auth", "public", "Sign out and revoke the current session"),
    ("get", "/auth/me", "Auth", "any user", "Current user"),
    ("post", "/auth/forgot-password", "Auth", "public", "Request a password reset token"),
    ("post", "/auth/reset-password", "Auth", "public", "Set a new password using a reset token"),
    ("put", "/auth/profile", "Auth", "any user", "Update own profile"),
    ("put", "/auth/password", "Auth", "any user", "Change own password (revokes other sessions)"),
    ("post", "/auth/sessions/revoke-all", "Auth", "any user", "Sign out everywhere else"),
    // Admin: students
    ("get", "/admin/students", "Students", "admin", "List students (search, active, page, limit)"),
    ("post", "/admin/students", "Students", "admin", "Create a student"),
    ("get", "/admin/students/options", "Students", "admin", "All active students (id, name, email)"),
    ("get", "/admin/students/{id}", "Students", "admin", "Get a student"),
    ("put", "/admin/students/{id}", "Students", "admin", "Update name, email or active flag"),
    ("post", "/admin/students/{id}/password", "Students", "admin", "Set a student's password"),
    // Taxonomy
    ("get", "/subjects", "Catalogue", "any user", "List subjects"),
    ("post", "/admin/subjects", "Catalogue", "admin", "Create a subject"),
    ("put", "/admin/subjects/{id}", "Catalogue", "admin", "Update a subject"),
    ("delete", "/admin/subjects/{id}", "Catalogue", "admin", "Delete a subject without questions"),
    ("get", "/categories", "Catalogue", "any user", "List categories (optional subject_id)"),
    ("post", "/admin/categories", "Catalogue", "admin", "Create a category"),
    ("put", "/admin/categories/{id}", "Catalogue", "admin", "Rename a category"),
    ("delete", "/admin/categories/{id}", "Catalogue", "admin", "Delete a category without questions"),
    // Question bank
    ("get", "/admin/questions", "Question bank", "admin", "Search, filter, sort and page questions"),
    ("post", "/admin/questions", "Question bank", "admin", "Create a question (MCQ or True/False)"),
    ("get", "/admin/questions/{id}", "Question bank", "admin", "Get a question and where it is used"),
    ("put", "/admin/questions/{id}", "Question bank", "admin", "Edit a question"),
    ("delete", "/admin/questions/{id}", "Question bank", "admin", "Delete a never-used question"),
    ("post", "/admin/questions/{id}/archive", "Question bank", "admin", "Archive a question"),
    ("post", "/admin/questions/{id}/restore", "Question bank", "admin", "Restore an archived question"),
    ("post", "/admin/questions/import", "Question bank", "admin", "Bulk import (JSON rows, up to 1000)"),
    ("get", "/admin/questions/export", "Question bank", "admin", "Bulk export as CSV or JSON"),
    // Examinations
    ("get", "/admin/exams", "Examinations", "admin", "List examinations"),
    ("post", "/admin/exams", "Examinations", "admin", "Create a draft examination"),
    ("post", "/admin/exams/generate-paper", "Examinations", "admin", "Auto-select questions (preview only)"),
    ("get", "/admin/exams/{id}", "Examinations", "admin", "Get an examination"),
    ("put", "/admin/exams/{id}", "Examinations", "admin", "Edit an examination"),
    ("delete", "/admin/exams/{id}", "Examinations", "admin", "Delete a draft examination"),
    ("put", "/admin/exams/{id}/paper", "Examinations", "admin", "Set the draft paper (manual selection)"),
    ("get", "/admin/exams/{id}/preview", "Examinations", "admin", "Preview the paper"),
    ("post", "/admin/exams/{id}/publish", "Examinations", "admin", "Publish and freeze the paper snapshot"),
    ("post", "/admin/exams/{id}/archive", "Examinations", "admin", "Archive an examination"),
    ("post", "/admin/exams/{id}/release-results", "Examinations", "admin", "Release results to students"),
    ("get", "/admin/exams/{id}/results", "Results", "admin", "All scored attempts"),
    ("get", "/admin/exams/{id}/results/export", "Results", "admin", "Export results as CSV"),
    ("get", "/admin/exams/{id}/analytics", "Results", "admin", "Score distribution and per-question accuracy"),
    ("get", "/admin/exams/{id}/leaderboard", "Results", "admin", "Leaderboard"),
    ("get", "/admin/dashboard", "System", "admin", "Dashboard counters"),
    ("get", "/admin/audit-logs", "System", "admin", "Audit log"),
    // Student
    ("get", "/student/exams", "Student", "student", "Examinations available to me"),
    ("get", "/student/exams/{id}", "Student", "student", "Examination details and instructions"),
    ("post", "/student/exams/{id}/start", "Student", "student", "Start or resume an attempt"),
    ("get", "/student/exams/{id}/leaderboard", "Student", "student", "Leaderboard (when results are visible)"),
    ("get", "/student/attempts", "Student", "student", "My examination history"),
    ("get", "/student/attempts/{id}", "Student", "student", "Attempt state with questions and saved answers"),
    ("put", "/student/attempts/{id}/answers/{question_id}", "Student", "student", "Autosave / clear / flag an answer"),
    ("post", "/student/attempts/{id}/submit", "Student", "student", "Submit (idempotent)"),
    ("get", "/student/attempts/{id}/result", "Student", "student", "Result and answer review"),
    ("get", "/student/analytics", "Student", "student", "My performance analytics"),
];

/*
 Generates the OpenAPI specification from the centralized route table.

 Builds path parameters, operation metadata, standard responses, request
 body definitions, and cookie-based security requirements.
*/
pub fn spec() -> Value {
    let mut paths: Map<String, Value> = Map::new();
    for (method, path, tag, access, summary) in ROUTES {
        let mut params: Vec<Value> = vec![];
        for segment in path.split('/') {
            if let Some(name) = segment.strip_prefix('{').and_then(|s| s.strip_suffix('}')) {
                params.push(json!({ "name": name, "in": "path", "required": true, "schema": { "type": "string" } }));
            }
        }
        let mut op = json!({
            "tags": [tag],
            "summary": summary,
            "description": format!("Access: **{access}**"),
            "parameters": params,
            "responses": {
                "200": { "description": "Success" },
                "400": { "description": "Validation error" },
                "401": { "description": "Not signed in" },
                "403": { "description": "Not allowed" },
                "404": { "description": "Not found" },
                "409": { "description": "Conflict with current state" },
            },
        });
        if *access != "public" {
            op["security"] = json!([{ "cookieAuth": [] }]);
        }
        if matches!(*method, "post" | "put") {
            op["requestBody"] = json!({ "content": { "application/json": { "schema": { "type": "object" } } } });
        }
        paths
            .entry(path.to_string())
            .or_insert_with(|| json!({}))
            .as_object_mut()
            .expect("path item")
            .insert(method.to_string(), op);
    }
    json!({
        "openapi": "3.0.3",
        "info": {
            "title": "EvalSuite API",
            "version": env!("CARGO_PKG_VERSION"),
            "description": "REST API of the EvalSuite examination management system. Authentication uses an HttpOnly session cookie set by POST /auth/login. All timestamps are epoch milliseconds. Errors use the shape { \"error\": { \"code\", \"message\" } }.",
        },
        "servers": [{ "url": "/api/v1" }],
        "components": {
            "securitySchemes": { "cookieAuth": { "type": "apiKey", "in": "cookie", "name": "evalsuite_session" } }
        },
        "paths": paths,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /*
     Verifies that the generated OpenAPI specification contains registered
     routes and exposes the expected operation metadata.
    */
    #[test]
    fn spec_lists_every_route() {
        let s = spec();
        let paths = s["paths"].as_object().unwrap();
        assert!(paths.contains_key("/auth/login"));
        assert!(paths["/admin/exams/{id}"].as_object().unwrap().contains_key("delete"));
        assert_eq!(paths["/auth/login"]["post"]["tags"][0], "Auth");
    }
}
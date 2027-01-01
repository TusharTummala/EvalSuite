/*
 =============================================================================
 EvalSuite Backend Entry Point
 =============================================================================

 Initializes and starts the EvalSuite backend application.

 Responsibilities:
   - Load environment variables and initialize structured logging.
   - Load application configuration and establish a MongoDB connection.
   - Create database indexes and seed the initial administrator account.
   - Start a background task to automatically submit expired exam attempts.
   - Initialize shared application state and configure API routes.
   - Bind the HTTP server and handle graceful shutdown on termination.

 =============================================================================
*/

use evalsuite::{api, attempts, auth::limiter::LoginLimiter, config::Config, database::Db, users, AppState};
use std::{sync::Arc, time::Duration};
use tracing_subscriber::EnvFilter;

/*
 Initializes the application, its dependencies, and background services.
 Starts the HTTP server and performs graceful shutdown when interrupted.
*/

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,tower_http=info")))
        .init();

    let config = Config::from_env();
    tracing::info!("connecting to MongoDB database '{}'", config.mongo_db);
    let db = match Db::connect(&config).await {
        Ok(db) => db,
        Err(e) => {
            eprintln!("could not connect to MongoDB at {}: {e}", config.mongo_uri);
            eprintln!("start it with `docker compose up -d mongo` or set MONGODB_URI.");
            std::process::exit(1);
        }
    };
    db.ensure_indexes().await.expect("failed to create indexes");
    users::seed_admin(&db, &config).await.expect("failed to seed the admin account");

    /*
     Starts a periodic background task that identifies and submits expired
     examination attempts, including attempts whose students have disconnected.
    */

    // FR-42: auto-submit expired attempts even if the student's browser never comes back.
    let sweeper_db = db.clone();
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(20));
        loop {
            tick.tick().await;
            attempts::service::sweep(&sweeper_db).await;
        }
    });

    let state = AppState { db, config: Arc::new(config.clone()), limiter: Arc::new(LoginLimiter::default()) };
    let app = api::router(state);

    let listener = tokio::net::TcpListener::bind(&config.bind_addr).await.expect("failed to bind");
    tracing::info!("EvalSuite API listening on http://{} (docs at /api/docs)", config.bind_addr);
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
            tracing::info!("shutting down");
        })
        .await
        .expect("server error");
}


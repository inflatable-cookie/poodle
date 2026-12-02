//! Update projection, rejection copy, and download labels.

use poodle_headless::update::*;
use serde_json::json;

use super::fixtures::{cases, Fixture};

fn update(group: &str, name_field: &str, run: impl FnMut(Fixture<'_>)) {
    cases(
        include_str!("../../vectors/update.json"),
        "update",
        &["views", "rejections", "downloadLabels"],
        group,
        name_field,
        run,
    );
}

const REJECTIONS: &[(&str, UpdateRejectionCode)] = &[
    ("staleAuthority", UpdateRejectionCode::StaleAuthority),
    ("noOffer", UpdateRejectionCode::NoOffer),
    ("unavailable", UpdateRejectionCode::Unavailable),
    ("channelMismatch", UpdateRejectionCode::ChannelMismatch),
    ("unreachable", UpdateRejectionCode::Unreachable),
    ("signatureRejected", UpdateRejectionCode::SignatureRejected),
    ("notWritable", UpdateRejectionCode::NotWritable),
    ("malformedArtifact", UpdateRejectionCode::MalformedArtifact),
    ("installFailed", UpdateRejectionCode::InstallFailed),
];

fn action_name(action: UpdateStatusAction) -> &'static str {
    match action {
        UpdateStatusAction::Check => "check",
        UpdateStatusAction::Install => "install",
        UpdateStatusAction::Defer => "defer",
        UpdateStatusAction::DownloadAgain => "downloadAgain",
    }
}

fn availability(input: Fixture<'_>) -> UpdateAvailabilityProjection {
    match input.get("state").string() {
        "offer" => {
            input.shape(&["state", "version", "reason", "notes"]);
            UpdateAvailabilityProjection::Offer {
                version: input.get("version").string().to_owned(),
                reason: input.get("reason").parse(&[
                    ("staged", OfferReason::Staged),
                    ("belowMinimumVersion", OfferReason::BelowMinimumVersion),
                    ("userInitiated", OfferReason::UserInitiated),
                ]),
                notes: input
                    .get("notes")
                    .nullable(|field| field.string().to_owned()),
            }
        }
        "unavailableForTarget" => UpdateAvailabilityProjection::UnavailableForTarget {
            version: input
                .shape(&["state", "version"])
                .get("version")
                .string()
                .to_owned(),
        },
        "aheadOfChannel" => {
            input.shape(&["state", "installed", "channel"]);
            UpdateAvailabilityProjection::AheadOfChannel {
                installed: input.get("installed").string().to_owned(),
                channel: input.get("channel").string().to_owned(),
            }
        }
        "managedElsewhere" => {
            input.shape(&["state", "version", "manager"]);
            UpdateAvailabilityProjection::ManagedElsewhere {
                version: input.get("version").string().to_owned(),
                manager: input
                    .get("manager")
                    .parse(&[("homebrewFormula", InstallManager::HomebrewFormula)]),
            }
        }
        state => input.fail(&format!("unknown availability state {state:?}")),
    }
}

fn progress(input: Fixture<'_>) -> UpdateProgressProjection {
    match input.get("state").string() {
        "downloading" => UpdateProgressProjection::Downloading {
            fraction: input
                .shape(&["state", "fraction"])
                .get("fraction")
                .nullable(Fixture::number),
        },
        "verifying" => {
            input.shape(&["state"]);
            UpdateProgressProjection::Verifying
        }
        state => input.fail(&format!("unknown progress state {state:?}")),
    }
}

fn deferral(input: Fixture<'_>) -> UpdateDeferral {
    input.shape(&["version", "cause"]);
    let cause = input.get("cause").shape(&["cause", "detail"]).get("cause");
    if cause.string() != "workInFlight" {
        cause.fail("expected workInFlight");
    }
    UpdateDeferral {
        version: input.get("version").string().to_owned(),
        cause: DeferralCause::WorkInFlight {
            detail: input.get("cause").get("detail").string().to_owned(),
        },
    }
}

#[test]
fn views_match_the_shared_vectors() {
    update("views", "id", |row| {
        row.shape(&["id", "input", "expect"]);
        let input = row.get("input");
        input.shape(&[
            "status",
            "availability",
            "lastRejection",
            "lastRejectionDetail",
            "progress",
            "deferral",
            "aheadOfChannel",
        ]);
        let status = input.get("status").shape(&["kind"]).get("kind").parse(&[
            ("idle", UpdateControllerStatus::Idle),
            ("loading", UpdateControllerStatus::Loading),
            ("ready", UpdateControllerStatus::Ready),
        ]);
        let view = update_status_view(UpdateStatusInput {
            status,
            availability: input.optional("availability").map(availability),
            progress: input.optional("progress").map(progress),
            deferral: input.optional("deferral").map(deferral),
            last_rejection: input
                .optional("lastRejection")
                .map(|field| field.parse(REJECTIONS)),
            last_rejection_detail: input
                .optional("lastRejectionDetail")
                .and_then(|field| field.nullable(|value| value.string().to_owned())),
            ahead_of_channel: input.optional("aheadOfChannel").map(|ahead| {
                ahead.shape(&["installed", "channel"]);
                UpdateAheadOfChannel {
                    installed: ahead.get("installed").string().to_owned(),
                    channel: ahead.get("channel").string().to_owned(),
                }
            }),
            channel: None,
            installed_version: None,
        });
        row.assert_eq(
            "expect",
            json!({
                "state": view.state.as_str(),
                "tone": view.tone.as_str(),
                "title": view.title,
                "body": view.body,
                "actions": view.actions.into_iter().map(action_name).collect::<Vec<_>>(),
                "progress": view.progress.map(|progress| json!({ "fraction": progress.fraction })),
                "busy": view.busy,
                "notice": view.notice.map(|notice| json!({
                    "tone": match notice.tone {
                        UpdateStatusNoticeTone::Neutral => "neutral",
                        UpdateStatusNoticeTone::Danger => "danger",
                    },
                    "message": notice.message,
                    "retry": notice.retry.map(action_name),
                })),
            }),
        );
    });
}

#[test]
fn rejections_match_the_shared_vectors() {
    let mut count = 0;
    update("rejections", "code", |row| {
        let code = row
            .shape(&["code", "message", "retry"])
            .get("code")
            .parse(REJECTIONS);
        row.assert_eq("message", json!(update_rejection_message(code)));
        row.assert_eq(
            "retry",
            json!(update_rejection_retry(code).map(action_name)),
        );
        count += 1;
    });
    assert_eq!(
        count,
        REJECTIONS.len(),
        "every rejection code needs a vector"
    );
}

#[test]
fn download_labels_match_the_shared_vectors() {
    update("downloadLabels", "id", |row| {
        let fraction = row.shape(&["id", "fraction", "expect"]).get("fraction");
        let number = fraction.nullable(|value| {
            if value.value.is_number() {
                value.number()
            } else {
                value.parse(&[
                    ("NaN", f64::NAN),
                    ("Infinity", f64::INFINITY),
                    ("-Infinity", f64::NEG_INFINITY),
                ])
            }
        });
        row.assert_eq("expect", json!(update_download_label(number)));
    });
}

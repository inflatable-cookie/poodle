use poodle_conformance::{cases, Backend, Identity, Probe, Reading, Receipt, Status};
use poodle_node::{Node, NodeKind};
use serde_json::{json, Value};

#[derive(Default)]
struct Fake {
    node: Node,
    drop_label: bool,
    ring_as_bar: bool,
}

impl Backend for Fake {
    fn mount(&mut self, root: &Node, _: [f32; 2]) {
        self.node = root.children[0].clone();
    }

    fn read(&mut self, _: &str, probe: Probe) -> Reading {
        let observation = match probe {
            Probe::A11y("label") => {
                json!(self.node.a11y.label.as_deref().filter(|_| !self.drop_label))
            }
            Probe::Paint { point: [x, y], rgb } => {
                let NodeKind::ProgressRing { fraction } = self.node.kind else {
                    panic!("expected a progress ring fixture");
                };
                let radius = (x - 12.0).hypot(y - 12.0);
                let track = (10.0..=12.0).contains(&radius);
                let angle = (x - 12.0).atan2(12.0 - y).rem_euclid(std::f32::consts::TAU);
                json!(match rgb {
                    [255, 0, 0] if self.ring_as_bar => x <= 24.0 * fraction,
                    [255, 0, 0] => track && angle <= std::f32::consts::TAU * fraction,
                    [0, 0, 255] => track,
                    _ => false,
                })
            }
            _ => return Reading::Unsupported("fixture fake only implements two probes".into()),
        };
        Reading::Observed(observation)
    }
}

#[test]
fn missing_accessibility_property_changes_pass_to_fail() {
    let case = cases()
        .find(|case| case.id == "a11y.label")
        .expect("label fixture");
    let mut backend = Fake::default();
    assert_eq!(case.run(&mut backend).status, Status::Pass);
    backend.drop_label = true;
    let result = case.run(&mut backend);
    assert_eq!(result.status, Status::Fail);
    assert_eq!(result.observation[0]["actual"], Value::Null);
    assert_eq!(result.observation[0]["expected"], "Run report");
}

#[test]
fn a_bar_cannot_pass_for_a_quarter_ring() {
    let case = cases()
        .find(|case| case.id == "kind.ProgressRing")
        .expect("ring fixture");
    let mut backend = Fake::default();
    assert_eq!(case.run(&mut backend).status, Status::Pass);
    backend.ring_as_bar = true;
    let result = case.run(&mut backend);
    assert_eq!(result.status, Status::Fail);
    assert_eq!(result.observation[0]["actual"], false);
    assert_eq!(result.observation[0]["expected"], true);
}

#[test]
fn receipt_rejects_invalid_case_results() {
    let identity = Identity {
        poodle_commit: "a".repeat(40),
        backend_commit: "b".repeat(40),
        lock_sha256: "c".repeat(64),
        platform: "test".into(),
    };
    let mut backend = Fake::default();
    let mut results = cases()
        .map(|case| poodle_conformance::ResultEntry {
            id: case.id,
            proof: case.proof,
            status: Status::NotRun,
            observation: json!("synthetic"),
        })
        .collect::<Vec<_>>();
    let activate = cases()
        .find(|case| case.id == "dispatch.activate")
        .expect("dispatch fixture");
    let dispatch = activate.run(&mut backend);
    assert_eq!(dispatch.status, Status::NotRun);
    assert!(activate.recorded.lock().expect("event recorder").is_empty());
    let dispatch_row = results
        .iter_mut()
        .find(|result| result.id == dispatch.id)
        .expect("dispatch result");
    *dispatch_row = dispatch;
    let receipt = Receipt::new(identity, results).expect("canonical IDs");
    let json = receipt.to_json().expect("encode receipt");
    assert_eq!(
        Receipt::from_json(json.as_bytes()).expect("validate receipt"),
        receipt
    );

    let mut baseline: Value = serde_json::from_str(&json).expect("receipt JSON");
    let ring_case = cases()
        .find(|case| case.id == "kind.ProgressRing")
        .expect("ring fixture");
    let ring = baseline["results"]
        .as_array_mut()
        .expect("rows")
        .iter_mut()
        .find(|row| row["id"] == ring_case.id)
        .expect("ring row");
    ring["status"] = json!("pass");
    ring["observation"] = Value::Array(
        ring_case
            .checks
            .iter()
            .map(|check| check.expected.clone())
            .collect(),
    );
    Receipt::from_json(&serde_json::to_vec(&baseline).expect("serialize"))
        .expect("valid passing observations");
    for (change, reason) in [
        ("unknown", "unknown case"),
        ("missing", "missing case"),
        ("duplicate", "duplicate case"),
        ("proof", "wrong proof level"),
        ("dispatch pass", "requires dispatch and cannot pass"),
        ("empty observations", "invalid passing observations"),
        ("contradictory observation", "invalid passing observations"),
        ("failure observation", "invalid passing observations"),
    ] {
        let mut altered = baseline.clone();
        let rows = altered["results"].as_array_mut().expect("receipt rows");
        let ring = rows
            .iter()
            .position(|row| row["id"] == "kind.ProgressRing")
            .expect("ring row");
        match change {
            "unknown" => rows[ring]["id"] = json!("unknown"),
            "missing" => {
                rows.remove(ring);
            }
            "duplicate" => rows.push(rows[ring].clone()),
            "proof" => rows[ring]["proof"] = json!("dispatch"),
            "empty observations" => rows[ring]["observation"] = json!([]),
            "contradictory observation" => rows[ring]["observation"][0] = json!("wrong"),
            "failure observation" => {
                rows[ring]["observation"][0] = json!({"actual": null, "expected": true})
            }
            "dispatch pass" => {
                let row = rows
                    .iter_mut()
                    .find(|row| row["id"] == "dispatch.activate")
                    .expect("dispatch row");
                row["status"] = json!("pass");
            }
            _ => unreachable!("test case"),
        }
        let bytes = serde_json::to_vec(&altered).expect("serialize altered receipt");
        let error = Receipt::from_json(&bytes).expect_err("invalid case manifest accepted");
        assert!(error.to_string().contains(reason), "{error}");
    }
}

#[test]
fn digest_preserves_sha256_hex_encoding() {
    assert_eq!(
        poodle_conformance::digest(b"abc"),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
}

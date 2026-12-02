//! Strict reads for the shared conformance vectors.

use std::collections::HashSet;
use std::fmt;

use serde_json::{json, Value};

#[derive(Clone)]
pub(super) struct Fixture<'a> {
    pub value: &'a Value,
    path: String,
}

impl fmt::Display for Fixture<'_> {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.path)
    }
}

impl<'a> Fixture<'a> {
    pub fn fail(&self, message: &str) -> ! {
        panic!("{}: {message}", self.path);
    }

    /// Reject unexpected fields. Required fields are checked when read.
    pub fn shape(&self, fields: &[&str]) -> &Self {
        let object = self
            .value
            .as_object()
            .unwrap_or_else(|| self.fail("expected an object"));
        for key in object.keys() {
            if !fields.contains(&key.as_str()) {
                self.fail(&format!("unknown field {key}"));
            }
        }
        self
    }

    pub fn optional(&self, key: &str) -> Option<Self> {
        let object = self
            .value
            .as_object()
            .unwrap_or_else(|| self.fail("expected an object"));
        object.get(key).map(|value| Self {
            value,
            path: format!("{}.{key}", self.path),
        })
    }

    pub fn get(&self, key: &str) -> Self {
        self.optional(key)
            .unwrap_or_else(|| self.fail(&format!("missing field {key}")))
    }

    pub fn groups<const N: usize>(&self, keys: [&str; N]) -> [Self; N] {
        self.shape(&keys);
        keys.map(|key| self.get(key))
    }

    pub fn fields(&self) -> impl Iterator<Item = (&'a str, Self)> + '_ {
        let object = self
            .value
            .as_object()
            .unwrap_or_else(|| self.fail("expected an object"));
        object.iter().map(|(key, value)| {
            (
                key.as_str(),
                Self {
                    value,
                    path: format!("{}.{key}", self.path),
                },
            )
        })
    }

    pub fn array(&self) -> Vec<Self> {
        self.value
            .as_array()
            .unwrap_or_else(|| self.fail("expected an array"))
            .iter()
            .enumerate()
            .map(|(index, value)| Self {
                value,
                path: format!("{}[{index}]", self.path),
            })
            .collect()
    }

    pub fn rows(&self) -> Vec<Self> {
        self.cases(None)
    }

    pub fn named_rows(&self) -> Vec<Self> {
        self.cases(Some("name"))
    }

    fn cases(&self, required_name: Option<&str>) -> Vec<Self> {
        let mut rows = self.array();
        if rows.is_empty() {
            self.fail("expected at least one case");
        }
        let mut names = HashSet::new();
        for row in &mut rows {
            let name = match required_name {
                Some(key) => Some(row.get(key)),
                None => row.optional("name"),
            };
            if let Some(name) = name {
                let name = name.string();
                row.path = format!("{}/{name}", self.path);
                let operation = row.optional("op").map(|field| field.string());
                if let Some(operation) = operation {
                    row.path = format!("{}/{operation}/{name}", self.path);
                }
                if name.is_empty() || !names.insert((operation, name)) {
                    row.fail("expected a unique, non-empty case name");
                }
            }
        }
        rows
    }

    pub fn string(&self) -> &'a str {
        self.value
            .as_str()
            .unwrap_or_else(|| self.fail("expected a string"))
    }

    pub fn strings(&self) -> Vec<String> {
        self.array()
            .iter()
            .map(|entry| entry.string().to_owned())
            .collect()
    }

    pub fn bool(&self) -> bool {
        self.value
            .as_bool()
            .unwrap_or_else(|| self.fail("expected a boolean"))
    }

    pub fn number(&self) -> f64 {
        self.value
            .as_f64()
            .filter(|value| value.is_finite())
            .unwrap_or_else(|| self.fail("expected a finite number"))
    }

    pub fn integer(&self) -> i64 {
        const MAX_SAFE_INTEGER: i64 = 9_007_199_254_740_991;
        let value = self.number();
        if value.fract() == 0.0 && value.abs() <= MAX_SAFE_INTEGER as f64 {
            value as i64
        } else {
            self.fail("expected a safe integer")
        }
    }

    pub fn count(&self) -> u64 {
        u64::try_from(self.integer())
            .unwrap_or_else(|_| self.fail("expected a non-negative integer"))
    }

    pub fn index(&self) -> usize {
        usize::try_from(self.count()).unwrap_or_else(|_| self.fail("index out of range"))
    }

    pub fn i32(&self) -> i32 {
        i32::try_from(self.integer()).unwrap_or_else(|_| self.fail("integer outside i32 range"))
    }

    pub fn unsigned<T: TryFrom<u64>>(&self) -> T {
        T::try_from(self.count()).unwrap_or_else(|_| self.fail("unsigned integer out of range"))
    }

    pub fn parse<T: Clone>(&self, choices: &[(&str, T)]) -> T {
        let value = self.string();
        choices
            .iter()
            .find(|(name, _)| *name == value)
            .map(|(_, result)| result.clone())
            .unwrap_or_else(|| self.fail(&format!("unknown value {value:?}")))
    }

    pub fn nullable<T>(&self, parse: impl FnOnce(&Self) -> T) -> Option<T> {
        (!self.value.is_null()).then(|| parse(self))
    }

    pub fn assert_eq(&self, expected: &str, actual: Value) {
        self.get(expected).assert_value(&actual);
    }

    pub fn assert_value(&self, actual: &Value) {
        assert_eq!(
            canonicalize(actual),
            canonicalize(self.value),
            "{}",
            self.path
        );
    }

    pub fn assert_array(&self, actual: Vec<Value>) {
        if !self.value.is_array() {
            self.fail("expected an array");
        }
        self.assert_value(&Value::Array(actual));
    }

    pub fn assert_fields(&self, actual: &Value) {
        for (key, expected) in self.fields() {
            let actual = actual
                .get(key)
                .unwrap_or_else(|| expected.fail("missing from actual output"));
            expected.assert_value(actual);
        }
    }
}

pub(super) fn document<'a>(value: &'a Value, file: &str) -> Fixture<'a> {
    Fixture {
        value,
        path: file.to_owned(),
    }
}

// The same declarations register the tests and define the exhaustive key check.
macro_rules! fixture_tests {
    ($raw:expr, $file:literal; $($runner:ident($($group:literal),+)),+ $(,)?) => {
        mod fixture_groups {
            fn with_document(run: impl FnOnce(super::Fixture<'_>)) {
                let value = serde_json::from_str($raw)
                    .unwrap_or_else(|error| panic!("{}: {error}", $file));
                run(super::document(&value, $file));
            }

            #[test]
            fn fixture_keys_match_runner_groups() {
                with_document(|doc| {
                    doc.groups(["description", $($($group,)+)+]);
                    doc.get("description").string();
                });
            }

            $(
                #[test]
                fn $runner() {
                    with_document(|doc| super::$runner($(&doc.get($group)),+));
                }
            )+
        }
    };
}

pub(super) use fixture_tests;

/// Compare JSON numbers by their f64 representation, as in the web runner.
fn canonicalize(value: &Value) -> Value {
    match value {
        Value::Number(number) => json!(number.as_f64().expect("JSON number fits in f64")),
        Value::Array(entries) => Value::Array(entries.iter().map(canonicalize).collect()),
        Value::Object(map) => Value::Object(
            map.iter()
                .map(|(key, entry)| (key.clone(), canonicalize(entry)))
                .collect(),
        ),
        other => other.clone(),
    }
}

pub(super) fn cases(
    raw: &str,
    file: &str,
    groups: &[&str],
    group: &str,
    name_field: &str,
    mut run: impl FnMut(Fixture<'_>),
) {
    let doc: Value = serde_json::from_str(raw).unwrap_or_else(|err| panic!("{file}: {err}"));
    let fixture = document(&doc, file);
    for row in fixture.shape(groups).get(group).cases(Some(name_field)) {
        run(row);
    }
}

pub(super) fn steps<'a>(row: &Fixture<'a>) -> Vec<Fixture<'a>> {
    let steps = row.get("steps").array();
    if steps.is_empty() {
        row.fail("expected at least one step");
    }
    for step in &steps {
        step.shape(&["event", "expect"]);
    }
    steps
}

#[test]
#[should_panic(expected = "sample.pins/bad-pin.fromIndex: expected a finite number")]
fn malformed_nested_field_names_its_case() {
    cases(
        r#"{"pins":[{"name":"bad-pin","fromIndex":"1"}]}"#,
        "sample",
        &["pins"],
        "pins",
        "name",
        |row| {
            row.get("fromIndex").index();
        },
    );
}

#[test]
#[should_panic(expected = "sample.pins/bad-pin.effects: expected an array")]
fn malformed_effects_fail_even_when_the_machine_emits_nothing() {
    let value = json!({ "pins": [{ "name": "bad-pin", "effects": null }] });
    for row in document(&value, "sample").get("pins").named_rows() {
        row.get("effects").assert_array(Vec::new());
    }
}

//! Strict fixture reads for the shared behavior, audio, and update vectors.

use std::collections::HashSet;

use serde_json::Value;

use super::super::canonicalize;

pub(super) struct Fixture<'a> {
    pub value: &'a Value,
    path: String,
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

    pub fn string(&self) -> &'a str {
        self.value
            .as_str()
            .unwrap_or_else(|| self.fail("expected a string"))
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
        let field = self.get(expected);
        assert_eq!(
            canonicalize(&actual),
            canonicalize(field.value),
            "{}",
            field.path
        );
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
    let fixture = Fixture {
        value: &doc,
        path: file.to_owned(),
    };
    let rows = fixture.shape(groups).get(group).array();
    assert!(
        !rows.is_empty(),
        "{file}/{group}: expected at least one case"
    );
    let mut names = HashSet::new();
    for row in rows {
        let name = row.get(name_field).string();
        let case = Fixture {
            value: row.value,
            path: format!("{file}/{group}/{name}"),
        };
        if name.is_empty() || !names.insert(name) {
            case.fail("expected a unique, non-empty case name");
        }
        run(case);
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
#[should_panic(expected = "sample/pins/bad-pin.fromIndex: expected a finite number")]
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

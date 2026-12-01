#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct IconProviderSpec {
    pub icon_set_name: Option<String>,
}

impl IconProviderSpec {
    pub fn new() -> Self {
        Self::default()
    }
}

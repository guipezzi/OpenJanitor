//! The bundled rules' names and descriptions in other languages (PLANNING.md
//! §7.7 and D37), from `rules/locales/<language>.toml`, keyed by rule id.
//! English lives in the rule files themselves.
//!
//! The UI looks each rule up by id, so results already on screen switch
//! language at once, the elevated helper's included.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Translation files shipped with OpenJanitor, by language tag.
const BUNDLED: &[(&str, &str)] = &[("pt-BR", include_str!("../../../rules/locales/pt-BR.toml"))];

/// A rule's name and description in one language.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RuleText {
    pub name: String,
    pub description: String,
}

/// Language tag → rule id → that rule's text in that language.
pub type RuleTexts = BTreeMap<String, BTreeMap<String, RuleText>>;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LocaleFile {
    #[serde(default)]
    rules: BTreeMap<String, RuleText>,
}

#[derive(Debug, thiserror::Error)]
#[error("rules/locales/{language}.toml: {source}")]
pub struct TranslationError {
    language: String,
    #[source]
    source: toml::de::Error,
}

/// The translations shipped with OpenJanitor.
pub fn bundled_rule_texts() -> Result<RuleTexts, TranslationError> {
    BUNDLED
        .iter()
        .map(|(language, contents)| {
            let file: LocaleFile = toml::from_str(contents).map_err(|source| TranslationError {
                language: language.to_string(),
                source,
            })?;
            Ok((language.to_string(), file.rules))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use super::*;
    use crate::rule::RuleSet;

    #[test]
    fn every_bundled_rule_is_translated_and_nothing_else() {
        let rules = RuleSet::bundled().unwrap();
        let ids: BTreeSet<&str> = rules.iter().map(|rule| rule.rule.id.as_str()).collect();
        let texts = bundled_rule_texts().unwrap();
        assert_eq!(
            texts.keys().map(String::as_str).collect::<Vec<_>>(),
            ["pt-BR"]
        );
        for (language, translated) in &texts {
            let translated_ids: BTreeSet<&str> = translated.keys().map(String::as_str).collect();
            let missing: Vec<_> = ids.difference(&translated_ids).collect();
            let unknown: Vec<_> = translated_ids.difference(&ids).collect();
            assert!(missing.is_empty(), "{language} lacks {missing:?}");
            assert!(
                unknown.is_empty(),
                "{language} has unknown rules {unknown:?}"
            );
            for (id, text) in translated {
                assert!(!text.name.trim().is_empty(), "{language} {id}: no name");
                assert!(
                    !text.description.trim().is_empty(),
                    "{language} {id}: no description"
                );
            }
        }
    }

    #[test]
    fn a_misspelled_field_is_an_error() {
        let file = "[rules.\"windows.temp.user\"]\nname = \"a\"\ndescripton = \"b\"\n";
        assert!(toml::from_str::<LocaleFile>(file).is_err());
    }
}

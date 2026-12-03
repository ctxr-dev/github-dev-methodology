import assert from "node:assert/strict";
import { test } from "node:test";
import { read } from "../../../tools/secrets/readers/security-utilities-cs.mjs";

const B62 = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890";
const B64 = `${B62}+/`;
const HEX = "1234567890abcdef";
const SAFE = String.raw`${B62}_\-`;
const UNRESERVED = String.raw`~.${SAFE}`;
const classOf = (name, body, base = "RegexPattern") =>
  `using System;\nnamespace Microsoft.Security.Utilities\n{\n    public class ${name}${base === "" ? "" : ` : ${base}`}\n    {\n${body}\n    }\n}\n`;
const ctor = (name, lines) => `        public ${name}()\n        {\n${lines.map((line) => `            ${line}`).join("\n")}\n        }`;
const examples = (...lines) => `        public override IEnumerable<string> GenerateTruePositiveExamples()\n        {\n${lines.map((line) => `            yield return ${line};`).join("\n")}\n        }`;

const NUGET = classOf(
  "NuGetApiKey",
  [
    '        private const string Base32 = "abcdefghijklmnopqrstuvwxyz234567";',
    ctor("NuGetApiKey", [
      'Id = "SEC101/031";',
      "Name = nameof(NuGetApiKey);",
      "DetectionMetadata = DetectionMetadata.FixedSignature | DetectionMetadata.HighEntropy | DetectionMetadata.HighConfidence;",
      "// https://github.com/NuGet/NuGetGallery/blob/main/src/ApiKeyV4.cs",
      'Pattern = "(?i)(^|[^a-z0-9])(?P<refine>oy2[a-z2-7]{43})([^a-z0-9]|$)";',
      'Signatures = new HashSet<string>(new[] { "oy2", "OY2" });',
    ]),
    examples(
      '$"oy2a{WellKnownRegexPatterns.RandomLowercase(15)}a"',
      '$"oy2{WellKnownRegexPatterns.GenerateString(Base32, 43)}"',
    ),
  ].join("\n\n"),
  "RegexPattern, IHighPerformanceScannableKey",
);

const NPM = classOf(
  "NpmAuthorKey",
  ctor("NpmAuthorKey", [
    'Id = "SEC101/050";',
    "Name = nameof(NpmAuthorKey);",
    'Pattern = @$"{WellKnownRegexPatterns.PrefixBase62}(?P<refine>npm_[{WellKnownRegexPatterns.Base62}]{{36}}){WellKnownRegexPatterns.SuffixBase62}";',
  ]),
);

const DATABRICKS = classOf(
  "AzureDatabricksPat",
  ctor("AzureDatabricksPat", [
    'Id = "SEC101/110";',
    "Name = nameof(AzureDatabricksPat);",
    'Pattern = $"(?:^|[^0-9a-f\\\\-])(?P<refine>dapi[0-9a-f\\\\-]{{32,34}})(?:[^0-9a-f\\\\-]|$)";',
  ]),
);

const AAD_EXAMPLES = ["yyy7Q~" + "y".repeat(31), "zzz8Q~" + "z".repeat(31) + "blP"];
const AAD = classOf(
  "AadClientAppIdentifiableCredentials",
  [
    ctor("AadClientAppIdentifiableCredentials", [
      'Id = "SEC101/156";',
      'Name = "AadClientAppIdentifiableCredentials";',
      "Pattern = $\"{WellKnownRegexPatterns.PrefixUrlUnreserved}(?P<refine>[{WellKnownRegexPatterns.RegexEncodedUrlUnreserved}]{{3}}(7|8)Q~[{WellKnownRegexPatterns.RegexEncodedUrlUnreserved}]{{31,34}}){WellKnownRegexPatterns.SuffixUrlUnreserved}\";",
    ]),
    examples(...AAD_EXAMPLES.map((value) => `$"${value}"`)),
  ].join("\n\n"),
);

const CASK = classOf(
  "UnclassifiedLegacyCommonAnnotatedSecurityKey",
  [
    '        public const string LegacyCaskSignature = "JQQJ";',
    '        public const string LegacyCaskPattern = $"{WellKnownRegexPatterns.PrefixBase62}(?P<refine>[{WellKnownRegexPatterns.Base62}]{{52}}{LegacyCaskSignature}9(?:9|D|H)){WellKnownRegexPatterns.SuffixBase62}";',
    ctor("UnclassifiedLegacyCommonAnnotatedSecurityKey", ['Id = "SEC101/200";', "Name = nameof(UnclassifiedLegacyCommonAnnotatedSecurityKey);", "Pattern = LegacyCaskPattern;"]),
  ].join("\n\n"),
);

const LOOSE = classOf(
  "LooseSasSecret",
  [
    ctor("LooseSasSecret", [
      'Id = "SEC101/060";',
      "Name = nameof(LooseSasSecret);",
      "DetectionMetadata = DetectionMetadata.HighEntropy | DetectionMetadata.MediumConfidence;",
      'Pattern = @$"(?i)(?:^|[?;&])(?:dsas_secret|sig)=(?P<refine>[0-9a-z\\/+%]{{43,129}}(?:=|%3d))";',
    ]),
    '        private const string FortyThreeSlashes = "%2f%2f%2f";',
    examples('$"dsas_secret={WellKnownRegexPatterns.RandomBase64(43)}="', '@$"dsas_secret={FortyThreeSlashes}%3D"'),
    "        public override IEnumerable<string> GenerateFalsePositiveExamples()\n        {\n            yield return @$\"dsas_secret={FortyThreeSlashes}\";\n        }",
  ].join("\n\n"),
);

const ESCAPED = classOf(
  "EscapedKey",
  [
    '        private const string Signature = "oy2.+";',
    ctor("EscapedKey", ['Id = "SEC101/900";', "Name = nameof(EscapedKey);", 'Pattern = @$"a{Regex.Escape(Signature)}b";']),
  ].join("\n\n"),
);

const CROSS_FILE = classOf(
  "AzureFunctionIdentifiableKey",
  `        public AzureFunctionIdentifiableKey() : base(IdentifiableMetadata.AzureFunctionSignature)\n        {\n            Id = "SEC101/158";\n            Name = nameof(AzureFunctionIdentifiableKey);\n            Pattern = @$"{WellKnownRegexPatterns.PrefixUrlSafeBase64}(?P<refine>[{WellKnownRegexPatterns.RegexEncodedUrlSafeBase64}]{{44}}{Regex.Escape(Signature)}[A-Z]{{5}})";\n        }`,
  "IdentifiableKey",
);

const RUNTIME_BUILT = classOf(
  "RuntimeBuilt",
  ctor("RuntimeBuilt", ['Id = "SEC101/901";', "Name = nameof(RuntimeBuilt);", 'Pattern = string.Join("|", Patterns.Select(p => p.Pattern));']),
);

test("a regular string pattern is read with its id, its name and the (?P<name>) group unchanged", () => {
  const [rule, extra] = read(NUGET, "PreciselyClassifiedSecurityKeys/SEC101_031_NuGetApiKey.cs");
  assert.equal(extra, undefined);
  assert.equal(rule.id, "SEC101-031-NuGetApiKey");
  assert.equal(rule.regex, "(?i)(^|[^a-z0-9])(?P<refine>oy2[a-z2-7]{43})([^a-z0-9]|$)");
});

test("examples that need a random generator or a helper call are not carried and none is invented", () => {
  const [rule] = read(NUGET, "x.cs");
  assert.equal(rule.examples, undefined);
  assert.equal(rule.entropy, undefined);
});

test("interpolated verbatim strings resolve the well-known constants and brace escapes", () => {
  const [rule] = read(NPM, "x.cs");
  assert.equal(rule.id, "SEC101-050-NpmAuthorKey");
  assert.equal(rule.regex, `(^|[^${B62}])(?P<refine>npm_[${B62}]{36})([^${B62}]|$)`);
});

test("interpolated regular strings cook escapes and brace escapes", () => {
  const [rule] = read(DATABRICKS, "x.cs");
  assert.equal(rule.regex, String.raw`(?:^|[^0-9a-f\-])(?P<refine>dapi[0-9a-f\-]{32,34})(?:[^0-9a-f\-]|$)`);
});

test("literal true-positive examples are carried and the class name may be a plain string", () => {
  const [rule] = read(AAD, "x.cs");
  assert.equal(rule.id, "SEC101-156-AadClientAppIdentifiableCredentials");
  assert.equal(rule.regex, `(^|[^${UNRESERVED}+/])(?P<refine>[${UNRESERVED}]{3}(7|8)Q~[${UNRESERVED}]{31,34})([^${UNRESERVED}+/]|$)`);
  assert.deepEqual(rule.examples, AAD_EXAMPLES);
});

test("class constants feed the pattern through an identifier", () => {
  const [rule] = read(CASK, "x.cs");
  assert.equal(rule.id, "SEC101-200-UnclassifiedLegacyCommonAnnotatedSecurityKey");
  assert.equal(rule.regex, `(^|[^${B62}])(?P<refine>[${B62}]{52}JQQJ9(?:9|D|H))([^${B62}]|$)`);
});

test("an example built from a class constant is carried and false-positive examples are not", () => {
  const [rule] = read(LOOSE, "x.cs");
  assert.deepEqual(rule.examples, ["dsas_secret=%2f%2f%2f%3D"]);
  assert.equal(rule.regex, String.raw`(?i)(?:^|[?;&])(?:dsas_secret|sig)=(?P<refine>[0-9a-z\/+%]{43,129}(?:=|%3d))`);
});

test("a pattern that upstream rates as low or medium confidence is flagged heuristic", () => {
  assert.equal(read(LOOSE, "x.cs")[0].heuristic, true);
  assert.equal(read(NUGET, "x.cs")[0].heuristic, undefined);
});

test("Regex.Escape of a class constant follows the .NET escaping rules", () => {
  const [rule] = read(ESCAPED, "x.cs");
  assert.equal(rule.regex, String.raw`aoy2\.\+b`);
});

test("a pattern that needs another file or a runtime value is skipped", () => {
  assert.deepEqual(read(CROSS_FILE, "x.cs"), []);
  assert.deepEqual(read(RUNTIME_BUILT, "x.cs"), []);
});

test("every class of a file is read and the unreadable one is skipped", () => {
  const rules = read([NPM, CROSS_FILE, DATABRICKS, RUNTIME_BUILT].join("\n"), "x.cs");
  assert.deepEqual(rules.map((rule) => rule.id), ["SEC101-050-NpmAuthorKey", "SEC101-110-AzureDatabricksPat"]);
});

test("comments, preprocessor blocks, raw strings and char literals do not confuse the reader", () => {
  const source = classOf(
    "Noisy",
    [
      '        private const string Quote = "\\"";',
      "#if HIGH_PERFORMANCE_CODEGEN",
      '        IEnumerable<HighPerformancePattern> P => [ new(signature: "npm_", scopedRegex: """^.{4}[a-zA-Z0-9]{36}""", signaturePrefixLength: 0) ];',
      "#endif",
      "        /* Pattern = \"decoy\"; */",
      ctor("Noisy", ['Id = "SEC101/902";', "Name = nameof(Noisy);", "// Pattern = \"decoy\";", "char c = '\"';", 'Pattern = "real[0-9]{4}" + "tail";']),
    ].join("\n"),
  );
  const [rule] = read(source, "x.cs");
  assert.equal(rule.regex, "real[0-9]{4}tail");
});

test("a byte order mark at the start is ignored", () => {
  assert.equal(read(`\uFEFF${NPM}`, "x.cs").length, 1);
});

test("a file with only an interface or an enum reads as no rule", () => {
  assert.deepEqual(read("namespace Microsoft.Security.Utilities\n{\n    internal interface IScannableKey\n    {\n        string Signature { get; }\n    }\n}\n", "x.cs"), []);
  assert.deepEqual(read("public enum Kind\n{\n    A,\n    B,\n}\n", "x.cs"), []);
});

test("a file that holds no type declaration throws", () => {
  assert.throws(() => read('{"rules": []}', "x.cs"));
});

test("a class without a pattern reads as no rule", () => {
  assert.deepEqual(read(classOf("Helper", '        public const string Digit = "1234567890";', ""), "x.cs"), []);
});

const WELL_KNOWN_CONSTANTS = [
  '        public const string Digit = "1234567890";',
  '        public const string Hexadecimal = $"{Digit}abcdef";',
  '        public const string Lowercase = "abcdefghijklmnopqrstuvwxyz";',
  '        public const string Uppercase = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";',
  '        public const string Alpha = $"{Lowercase}{Uppercase}";',
  '        public const string Base62 = $"{Alpha}{Digit}";',
  '        public const string Base64 = $"{Base62}+/";',
  '        public const string UrlSafeBase64 = @$"{Base62}_\\-";',
  '        public const string UrlUnreserved = @$"{Base62}_~.\\-";',
  '        private const string End = "$";',
  '        private const string Start = "^";',
  '        public const string RegexEncodedUrlSafeBase64 = @$"{Base62}_\\-";',
  '        public const string RegexEncodedUrlUnreserved = @$"~.{RegexEncodedUrlSafeBase64}";',
  '        public const string PrefixUrlSafeBase64 = $"({Start}|[^{RegexEncodedUrlSafeBase64}])";',
  '        public const string SuffixUrlSafeBase64 = $"([^{RegexEncodedUrlSafeBase64}]|{End})";',
  '        public const string PrefixUrlUnreserved = $"({Start}|[^{RegexEncodedUrlUnreserved}+/])";',
  '        public const string SuffixUrlUnreserved = $"([^{RegexEncodedUrlUnreserved}+/]|{End})";',
  '        public const string PrefixBase62 = $"({Start}|[^{Base62}])";',
  '        public const string SuffixBase62 = $"([^{Base62}]|{End})";',
  '        public const string PrefixAllBase64 = @$"({Start}|[^{Base64}_\\-])";',
  '        public const string SuffixAllBase64 = @$"([^{Base64}_=\\-]|{End})";',
  '        public const string PrefixHexadecimal = $"({Start}|[^{Hexadecimal}])";',
  '        public const string SuffixHexadecimal = $"([^{Hexadecimal}]|{End})";',
].join("\n");
const WELL_KNOWN_NAMES = [...WELL_KNOWN_CONSTANTS.matchAll(/string (\w+) =/g)].map((match) => match[1]).filter((name) => !["End", "Start"].includes(name));

test("the built-in table of well-known constants equals the upstream constant block", () => {
  const user = classOf(
    "AllConstants",
    ctor("AllConstants", ['Id = "SEC101/903";', "Name = nameof(AllConstants);", `Pattern = ${WELL_KNOWN_NAMES.map((name) => `"<${name}>" + WellKnownRegexPatterns.${name}`).join(" + ")};`]),
  );
  const upstream = classOf("WellKnownRegexPatterns", WELL_KNOWN_CONSTANTS, "").replace("public class", "public static class");
  const withUpstream = read(`${user}\n${upstream}`, "x.cs");
  const builtIn = read(user, "x.cs");
  assert.equal(builtIn.length, 1);
  assert.deepEqual(builtIn, withUpstream);
  assert.ok(builtIn[0].regex.includes(`<Base64>${B64}`));
  assert.ok(builtIn[0].regex.includes(`<Hexadecimal>${HEX}`));
});

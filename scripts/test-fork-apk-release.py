import importlib.util
import unittest

spec = importlib.util.spec_from_file_location("fork_release", "scripts/fork-apk-release.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def release(tag, prerelease=False, draft=False, assets=()):
    return {"tag_name": tag, "prerelease": prerelease, "draft": draft, "assets": list(assets)}


class ResolverTests(unittest.TestCase):
    def test_no_change_with_existing_apk(self):
        result = module.resolve("1.4.6", [release("v1.4.6")], "1.4.6", release("v1.4.6", assets=[{"name": "x.apk"}]))
        self.assertEqual((result["build"], result["merge_tag"]), ("false", ""))

    def test_new_stable_version_merges_and_builds(self):
        result = module.resolve("1.4.6", [release("v1.4.7")], "1.4.7", None)
        self.assertEqual((result["build"], result["merge_tag"]), ("true", "v1.4.7"))

    def test_older_upstream_does_not_downgrade(self):
        result = module.resolve("1.4.8", [release("v1.4.7")], "1.4.7", None)
        self.assertEqual(result["merge_tag"], "")

    def test_prereleases_are_ignored(self):
        result = module.resolve("1.4.6", [release("v9.0.0-rc.1", prerelease=True), release("v1.4.5")], "1.4.5", None)
        self.assertEqual(result["merge_tag"], "")

    def test_existing_release_without_apk_retries_build(self):
        result = module.resolve("1.4.6", [release("v1.4.6")], "1.4.6", release("v1.4.6", assets=[{"name": "notes.txt"}]))
        self.assertEqual(result["build"], "true")

    def test_invalid_version_and_empty_api_fail(self):
        with self.assertRaises(ValueError):
            module.version_key("main")
        with self.assertRaises(ValueError):
            module.resolve("1.4.6", [], "1.4.6", None)


if __name__ == "__main__":
    unittest.main()

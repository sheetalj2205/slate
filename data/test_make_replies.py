"""python -m unittest discover data"""
import unittest

import make_replies as m


def row(edits=(), intents=("counter",), **flags):
    return {"id": "x", "edits": list(edits), "intents": list(intents), "flags": flags}


FEE = ("feeCents", 480_000, "$4.8k")


class Specs(unittest.TestCase):
    def test_split_sizes_and_exam_rules(self):
        for seed in ("a", "b", "c"):
            all_scenarios = m.scenarios(seed)
            groups = m.split(all_scenarios, seed)
            self.assertEqual({k: len(v) for k, v in groups.items()}, m.SPLIT)
            ids = [s["scenario"] for g in groups.values() for s in g]
            self.assertEqual(len(set(ids)), 100)
            self.assertGreaterEqual(sum(map(m.is_hard, groups["exam"])) * m.KEEP, 20)
            for i in m.INTENTS:
                self.assertTrue(any(i in s["intents"] for s in groups["exam"]))

    def test_every_prompt_is_different(self):
        prompts = [r["prompt"] for r in m.rows(m.scenarios("a"), "a", m.WRITE)]
        self.assertGreater(len(set(prompts)), 450)

    def test_more_practice_never_repeats_hidden_facts(self):
        groups = m.split(m.scenarios("a"), "a")
        hidden = groups["exam"] + groups["spare"]
        more = m.more_scenarios("a", hidden)
        self.assertEqual(len({s["scenario"] for s in more}), m.MORE)
        self.assertFalse(any(map(m.contradicts, more)))
        self.assertGreaterEqual(m.MORE * m.KEEP + 280, 1200)
        self.assertFalse({m.facts(s) for s in more} & {m.facts(s) for s in hidden})
        self.assertFalse({s["scenario"] for s in more} & {s["scenario"] for s in m.scenarios("a")})

    def test_keeps_at_most_four_of_each(self):
        kept = m.first_of_each([{"scenario": s} for s in "aaaaaabb"])
        self.assertEqual([k["scenario"] for k in kept], list("aaaabb"))

    def test_prompt_copies_every_exact_word(self):
        for r in m.rows(m.scenarios("b"), "b", 1):
            for _, _, words in r["edits"]:
                self.assertIn(f'"{words}"', r["prompt"])


class Checks(unittest.TestCase):
    def test_good_message(self):
        self.assertEqual(m.problems(row([FEE]), "Could do it for $4.8k."), [])

    def test_wrong_or_extra_amount(self):
        self.assertTrue(m.problems(row([FEE]), "Could do it for $4,900."))
        self.assertTrue(m.problems(row([FEE]), "You said $4,200, I need $4.8k."))
        self.assertTrue(m.problems(row([("feeCents", 480_000, "$4,800")]), "I need $4,800,000."))
        self.assertTrue(m.problems(row([FEE]), "Not 4200, I need $4.8k."))
        self.assertEqual(m.problems(row([("feeCents", 480_000, "4.8k")]), "I need $4.8k."), [])

    def test_question_mark(self):
        self.assertTrue(m.problems(row([FEE]), "$4.8k?"))
        self.assertTrue(m.problems(row(intents=["question"]), "Tell me when I get paid."))

    def test_extra_date_days_and_meta(self):
        self.assertTrue(m.problems(row(intents=["interested"]), "Sounds great, I can post Feb 20."))
        self.assertTrue(m.problems(row(intents=["interested"]), "Great, but 10 days only."))
        self.assertTrue(m.problems(row(intents=["interested"]), "Here's the reply: sounds great!"))

    def test_found_in_the_first_40(self):
        self.assertEqual(m.problems(row([("feeCents", 360_000, "$3,600")], ["counter", "question"]), "I'd need $3,600 instead. are ads included?"), [])
        self.assertTrue(m.problems(row(intents=["question"]), "I'm interested. How many rounds of edits?"))
        self.assertTrue(m.problems(row(intents=[]), "Sounds good! I never film on weekends."))
        self.assertTrue(m.problems(row(words=["fifteen hundred", "fifty hundred"]), "I need fifteen hundred, actually fifty hundred."))
        self.assertTrue(m.problems({**row(intents=["interested"]), "channel": "voice"}, "Sounds great 😊"))

    def test_quote_is_copied_from_the_message(self):
        done = m.finished({**row([("adsAllowed", False, "no paid ads")]), "scenario": "s", "channel": "text", "offer": {}}, "No paid ads please")
        self.assertEqual(done["answer"]["edits"][0]["quote"], "No paid ads")

    def test_questions_and_notes_are_lists(self):
        r = {**row(intents=["question"], about="pay", note="they never work with alcohol brands"), "scenario": "s", "channel": "text", "offer": {}}
        a = m.finished(r, "Hey! I never work with alcohol brands. When do I get paid?")["answer"]
        self.assertEqual(a["questions"], [{"text": "pay", "quote": "When do I get paid?"}])
        self.assertEqual(a["suggestedNotes"], [{"text": "they never work with alcohol brands", "quote": "I never work with alcohol brands."}])
        a = m.finished(r, "I need $3.6k, and when do I get paid? Thanks")["answer"]
        self.assertEqual(a["questions"][0]["quote"], "I need $3.6k, and when do I get paid?")
        a = m.finished({**r, "flags": {}}, "Sounds great")["answer"]
        self.assertEqual((a["questions"], a["suggestedNotes"]), ([], []))
        self.assertTrue(m.problems(row(intents=["question"]), "When do I get paid? Who approves it?"))


if __name__ == "__main__":
    unittest.main()

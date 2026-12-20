"use client";

import { useEffect, useState } from "react";

const WORDS = ["building?", "launching?", "automating?", "scoping?", "shipping?"];

export function RotatingWord() {
  const [wordIndex, setWordIndex] = useState(0);
  const [text, setText] = useState(WORDS[0]);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setText(WORDS[0]);
      return;
    }

    const current = WORDS[wordIndex];
    let delay = deleting ? 52 : 95;

    if (!deleting && text === current) {
      delay = 1900;
    } else if (deleting && text === "") {
      delay = 260;
    }

    const timer = window.setTimeout(() => {
      if (!deleting && text === current) {
        setDeleting(true);
      } else if (deleting && text === "") {
        setDeleting(false);
        setWordIndex((i) => (i + 1) % WORDS.length);
      } else if (deleting) {
        setText(current.slice(0, text.length - 1));
      } else {
        setText(current.slice(0, text.length + 1));
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [text, deleting, wordIndex]);

  return (
    <span className="typewriter-word" aria-label="building?">
      <em>{text || "\u00A0"}</em>
      <span className="typewriter-caret" aria-hidden="true" />
    </span>
  );
}

// What an answer says that a paper in LaTeX has, how the paper writes it, and whether the engine accepts
// the claim. The contract test asks the engine about each, all of them in one paper, so no two may be
// alike. The page has to find each that is accepted, alone and among the others.

const { raw } = String;

export const CLAIMS: readonly (readonly [claim: string, text: string, isAccepted: boolean])[] = [
  ["We gave 5 mg of it daily.", raw`We gave 5~mg of it daily.`, true],
  ["They took 7 mg of it weekly.", raw`They took 7\,mg of it weekly.`, true],
  ["Cells were grown in vitro first.", raw`Cells were grown \emph{in vitro} first.`, true],
  ["Others were grown in vivo first.", raw`Others were grown {\it in vivo} first.`, true],
  ["We called them “cases” here.", "We called them ``cases'' here.", true],
  ["The rate was lower (p < 0.05).", raw`The rate was lower ($p < 0.05$).`, true],
  ["The dose was lower (p < 0.01).", raw`The dose was lower (\(p < 0.01\)).`, true],
  [raw`The level \alpha was set before.`, raw`The level $\alpha$ was set before.`, true],
  ["Their mean age was 63.4 years.", raw`Their mean age was \mg{results.age.mean} years.`, true],
  ["It fell by 5% in all.", `${raw`It fell by 5\% in % why`}\nall.`, true],
  ["Müller’s naïve rule was used.", raw`M\"uller’s na\"{\i}ve rule was used.`, true],
  ["Most lived on one Straße there.", raw`Most lived on one Stra\ss e there.`, true],
  ["Smith et al. say so.", raw`Smith et al.\@ say so.`, true],
  ["Some were grown ex vivo first.", raw`Some were grown \emph{ex vivo}\/ first.`, true],
  // A formula on lines of its own, which the engine reads past.
  ["where a is the slope.", "$$ y = ax $$\nwhere $a$ is the slope.", true],
  [
    "The dose was 5 mg here.",
    `$$ y = bx $$\n${raw`where $b$ is so. The dose was 5~mg here. And $c$ is.`}`,
    true,
  ],
  [
    "The dose was 6 mg there.",
    `$$ y = dx $$\n${raw`where $d$ is so. The dose was 6~mg there, and $e$ is.`}`,
    false,
  ],
  ["We fitted this. It held.", "We fitted this.\n$$\ny = a + b\n$$\nIt held.", true],
  ["We fitted that. It held.", `We fitted that.\n${raw`\[ y = a + b \]`}\nIt held.`, true],
  [
    "We fitted both. They held.",
    `We fitted both.\n${raw`\begin{equation}\label{eq:both} y = a + b \end{equation}`}\nThey held.`,
    true,
  ],
  [
    "We fitted all. They held.",
    `We fitted all.\n${raw`\begin{align*} y &= a \\ z &= b \end{align*}`}\nThey held.`,
    true,
  ],
  ["We fitted it. That held.", "We fitted it.$$ y = a $$That held.", true],
  // A number that is counted as the paper is built, with what is typed round it.
  ["All of them are in Table 2 now.", raw`All of them are in Table~\ref{tab:all} now.`, true],
  ["The rest are in Table 3 now.", raw`The rest are in \autoref{tab:rest} now.`, true],
  ["See Table S1 there.", raw`See Table~\ref{tab:a} there.`, true],
  ["Look at Table 12 here.", raw`Look at Table~\ref{tab:a} here.`, true],
  ["See Tables 1 and 2 here.", raw`See Tables~\ref{tab:a} and~\ref{tab:b} here.`, true],
  ["It is shown in Figure 2a.", raw`It is shown in Figure~\ref{fig:surv}a.`, true],
  ["That is shown in Figure 2A.", raw`That is shown in Figure~\ref{fig:surv-a}.`, true],
  ["More is shown in Figure 3a.", raw`More is shown in Figure~\ref{fig:surv-a}.`, true],
  ["Equation (4) says how.", raw`Equation~\eqref{eq:how} says how.`, true],
  ["It follows from Equation (4).", raw`It follows from \Cref{eq:a}.`, true],
  ["All follows from (4).", raw`All follows from \eqref{eq:a}.`, true],
  ["Most follows from Equation (4).", raw`Most follows from Equation (\ref{eq:a}).`, true],
  ["We gave 5 mg of that.", raw`We gave \ref{tab:a} mg of that.`, true],
  ["See Patients 12 here.", raw`See \ref{tab:a} here.`, false],
  ["The 2nd rule held.", raw`The \ref{sec:a}nd rule held.`, false],
  ["The rule XH2 held.", raw`The rule X\ref{sec:a} held.`, false],
  ["In subsection 2 we say so.", raw`In sub\ref{sec:a} we say so.`, false],
  ["See Table two here.", raw`See Table~\ref{tab:c} here.`, false],
  // Nowhere, or in a comment only.
  ["We never wrote this.", "We wrote that.", false],
  ["It was dropped.", "% It was dropped.", false],
];

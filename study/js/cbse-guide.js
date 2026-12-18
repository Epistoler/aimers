// Original formative exercises. Each point has an explicit marking rule and hint.
const scienceScheme = "https://cbseacademic.nic.in/web_material/SQP/ClassX_2026_27/Science-MS.pdf";
const mathsScheme = "https://cbseacademic.nic.in/web_material/SQP/ClassX_2026_27/MathsStandard-MS.pdf";

function number(text) {
  const match = String(text).trim().replaceAll("−", "-").match(/^([+-]?\d{1,8})(?:\.(\d{1,8})|\s*\/\s*([+-]?\d{1,8}))?$/);
  if (!match) return null;
  const [, whole, decimal, fraction] = match;
  if (fraction) return BigInt(fraction) ? [BigInt(whole), BigInt(fraction)] : null;
  if (!decimal) return [BigInt(whole), 1n];
  return [BigInt(whole + decimal), 10n ** BigInt(decimal.length)];
}

function equal(a, b) {
  return a[0] * b[1] === b[0] * a[1];
}

export function evaluateItem(item, answers) {
  const points = item.points.map(({label, expected, marks, hint, type = "number"}, index) => {
    const input = String(answers[index] ?? "").trim();
    let valid;
    let correct = false;
    if (type === "choice") {
      valid = input !== "" && Number.isInteger(Number(input)) && item.points[index].options[Number(input)] !== undefined;
      correct = valid && Number(input) === expected;
    } else if (type === "set") {
      const values = input.split(/\s*[,;]\s*/).map(number);
      valid = values.length === expected.length && values.every(Boolean);
      const remaining = expected.map(number);
      correct = valid && values.every(value => {
        const match = remaining.findIndex(candidate => equal(value, candidate));
        if (match < 0) return false;
        remaining.splice(match, 1);
        return true;
      });
    } else {
      const value = number(input);
      valid = value !== null;
      correct = valid && equal(value, number(expected));
    }
    return {label, valid, correct, earned: correct ? marks : 0, marks, hint};
  });
  return {accepted: points.every(p => p.valid), score: points.reduce((sum, p) => sum + p.earned, 0),
    total: points.reduce((sum, p) => sum + p.marks, 0), points};
}

const choice = (label, options, expected, marks, hint) => ({label, options, expected, marks, hint, type: "choice"});
const numeric = (label, expected, marks, hint) => ({label, expected, marks, hint});

const reactions = [
  {equation:"H₂ + O₂ → H₂O", coefficients:[2,1,2], formulas:["H₂","O₂","H₂O"]},
  {equation:"Mg + O₂ → MgO", coefficients:[2,1,2], formulas:["Mg","O₂","MgO"]},
  {equation:"Al + O₂ → Al₂O₃", coefficients:[4,3,2], formulas:["Al","O₂","Al₂O₃"]},
];

const chemistry = {
  scheme:scienceScheme,
  units:[
    {title:"Atoms and equations",steps:[0,1]},
    {title:"Types of reactions",steps:[2]},
  ],
  stops:[
    {title:"Read the formula", visual:"3H₂O", note:"The number in front counts the entire formula. A subscript counts atoms inside one formula unit.",
      question:attempt => {
        const units = 2 + (attempt % 4);
        return {prompt:`Count the atoms represented by ${units}H₂O.`, points:[
          numeric("Hydrogen atoms", units * 2, 1, "Multiply the number of water molecules by two."),
          numeric("Oxygen atoms", units, 1, "Each water molecule contains one oxygen atom."),
        ]};
      }},
    {title:"Balance the reaction", visual:"H₂ + O₂ → H₂O", note:"Atoms are conserved. Balance the two sides by changing coefficients and keep each substance’s formula intact.",
      question:attempt => {
        const r = reactions[attempt % reactions.length];
        return {prompt:`Enter the smallest whole-number coefficients for ${r.equation}.`, points:[
          ...r.formulas.map((formula, index) => numeric(formula, r.coefficients[index], .5, "Count atoms on both sides, then reduce the coefficients to the smallest whole numbers.")),
          choice("What may change while balancing?", ["The chemical formulas", "The coefficients"], 1, .5, "Changing a subscript changes the substance."),
        ]};
      }},
    {title:"Recognise the pattern", visual:"A + B → AB", note:"In a combination reaction, two or more reactants form a single product. Decomposition follows the reverse pattern.",
      question:attempt => {
        const examples = ["2Mg + O₂ → 2MgO", "CaCO₃ → CaO + CO₂"];
        const index = attempt % examples.length;
        return {prompt:`Classify ${examples[index]}.`, points:[
          choice("Reaction type", ["Combination", "Decomposition"], index, 1, "Count the different substances on each side of the arrow."),
        ]};
      }},
  ],
};

const quadratics = {
  scheme:mathsScheme,
  units:[
    {title:"Write and solve",steps:[0,1]},
    {title:"What the roots tell us",steps:[2]},
  ],
  stops:[
    {title:"Read standard form", visual:"ax² + bx + c = 0", note:"Once the equation is in standard form, the signs belong to the coefficients. The coefficient of x² must be nonzero.",
      question:attempt => {
        const b = -(3 + (attempt % 5));
        const c = 2 + (attempt % 5);
        return {prompt:`Find the coefficients in 2x² − ${-b}x + ${c} = 0.`, points:[
          numeric("a", 2, 1, "Read the number multiplying x²."),
          numeric("b", b, 1, "Keep the minus sign on the x coefficient."),
          numeric("c", c, 1, "Find the term without x."),
        ]};
      }},
    {title:"Work from factors to roots", visual:"(x − p)(x − q) = 0", note:"If the product is zero, at least one factor is zero. The two roots can be given in either order.",
      question:attempt => {
        const p = 2 + (attempt % 4), q = p + 3;
        return {prompt:`For (x − ${p})(x − ${q}) = 0, use the zero-product rule and find the roots.`, points:[
          choice("Which condition gives the roots?", ["Each factor is set to zero in turn", "The two factors must be equal"], 0, 1, "A product is zero when one of its factors is zero."),
          {label:"Both roots, separated by a comma", expected:[p,q], marks:1, type:"set", hint:"Solve each linear factor separately."},
        ]};
      }},
    {title:"Predict the roots", visual:"D = b² − 4ac", note:"A positive discriminant gives two distinct real roots, zero gives a repeated root, and a negative value gives no real roots.",
      question:attempt => {
        const c = [3,4,5][attempt % 3], d = 16 - 4 * c;
        return {prompt:`Use the discriminant in x² + 4x + ${c} = 0.`, points:[
          numeric("Discriminant", d, 1, "Start with 4², then subtract 4 times a times c."),
          choice("Number of distinct real roots", ["Two", "One", "None"], attempt % 3, 1, "Use the sign of the discriminant."),
        ]};
      }},
  ],
};

export function guideFor(chapter) {
  if (chapter.subject_id === "science" && /^chemical reactions and equations$/i.test(chapter.title)) return chemistry;
  if (chapter.subject_id === "mathematics" && /^quadratic equations$/i.test(chapter.title)) return quadratics;
  return null;
}

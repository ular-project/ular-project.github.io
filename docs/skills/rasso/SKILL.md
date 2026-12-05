---
name: rasso
description: Use when writing a rasso program (a .rasso file) that queries a markdown schema/dataset or decides values with solution sets (search, optimisation, counting solutions).
---

# Writing rasso programs

The playground, to run these programs: https://ular-project.github.io/rasso-play/

rasso is a relational algebra. A program is a list of statements `Name := expression`. Operators put their
subscripts first in square brackets and their operand last in parentheses: `sigma[space >= 2](Crop)`.
Every rule below was checked by running a program. Examples use the garden data below, and every example program is given in full, under its file name, in [the appendix](#appendix-the-examples). In sections 1 to 10, a ```` ```rasso ```` block is a
whole program, run on that data, and its first line names its file; any other block is a sketch.

`example/data.md`, as a dataset is written (the schema, `example/schema.md`, has the same headings, no rows; both are in the appendix):

```markdown
### Bed

| bed symbol | area int | sunny bool |
|------------|----------|------------|
| North      |        4 | true       |
| South      |        3 | true       |
| Shade      |        5 | false      |

### Crop

| crop symbol | family symbol | space int | yield int | note string    |
|-------------|---------------|-----------|-----------|----------------|
| Tomato      | Nightshade    |         2 |         9 | needs stakes   |
| Pepper      | Nightshade    |         1 |         4 | Tomato         |
| Bean        | Legume        |         1 |         3 | climbs         |
| Pea         | Legume        |         1 |         2 | early          |
| Squash      | Gourd         |         3 |         8 | sprawls        |

### Gardener

| gardener string | bed symbol | hours int |
|-----------------|------------|-----------|
| Ana Ruiz        | North      |         5 |
| Ben Ode         | North      |         3 |
| Chi Wu          | South      |         4 |
```

## 1. Statements

- One statement is `Name := expression`. A statement may span several lines; two may share a line.
  `--` starts a comment to the end of the line.
- A statement may use only names defined **above** it (`Later is not a statement of this program, or not one above this`).
- A name may be defined again; later uses see the newest value.
- **The program's answer is the value of its last statement only.** Every statement is checked when it is
  built, used or not: a wrong attribute or name in it is an error. Only the work is deferred: an error that
  arises while computing rows (`min` over no tuples) in a statement the last one doesn't use is never raised.
- Build the answer step by step: one statement per idea (read, filter, combine, decide, list).

## 2. Names

- `D` is the database (the dataset). It is bound before the first statement. **Never name a statement `D`.**
- A database relation is reached only through `db_ref[Name](D)`, with the exact `### Name` of the schema
  (case-sensitive). Writing `Crop` without defining it is an error; a wrong name lists the ones that exist.
  Start a program with `Crop := db_ref[Crop](D)` lines.
- Identifiers: letters, digits, `_`, starting with a letter or `_`. Case-sensitive.
- Reserved words (lower case only; `All`, `Count` are fine) cannot name a statement or an attribute,
  not even an `-> name` result:
  `and or not join cross lateral union intersect except omega sigma pi rho exists in has_subset int rat
  float string symbol bool omega_sol sigma_sol gamma extend enum_sol enum flatten forget lift omega_msol
  sigma_msol enum_msol flatten_msol db_ref omega_db all asc desc true false`.
  `extend[yield * 2 -> desc](C)` fails to parse; `-> count` works (aggregate names like `count`, `sum`,
  `min`, `max` are not reserved).
- Attribute names come from the schema's header cells (`crop symbol` is attribute `crop`, domain `symbol`).
  Rename with `rho[old -> new](R)`.

## 3. Getting rows

A value is either a **description** (work not yet done) or **rows**. Only rows are an answer.

| Value | Rows? |
|---|---|
| `db_ref[Crop](D)` as is | rows (a given relation) |
| `omega[k symbol, v int]({<'a, 1>, <'b, 2>})` literal | rows |
| `sigma`, `pi`, `rho`, `join`, `cross`, `union`, `except`, `intersect`, `gamma`, `extend`, `lateral` of anything | description (deferred) |
| `forget(...)` | description |
| `omega[v 0..9](v % 2 = 0)` (heading + condition) | description (unrestricted relation) |
| `enum[...](R)` | **rows** (a sequence of tuples) |
| `pi[a](enum[...](R))` | rows |
| `flatten[](enum_sol[...](S))`, `flatten[k](...)` | **rows** |
| `sigma_sol`, `omega_sol` | description (solution set) |
| `enum_sol[...](S)` without flatten | not one relation: refused by the grader |

**Rule: the last statement is `enum[all](...)`, or `flatten[...](enum_sol[...](...))`.**
If it is a description the grader reads `ERROR: ... not yet computed: write enum[...](...)`.

```rasso
-- example/ex01_rows.rasso
-- crops that need at least 2 units of space, as rows
-- gives Tomato and Squash
Crop := db_ref[Crop](D)
Big := sigma[space >= 2](Crop)
Rows := enum[all](Big)
```

- `enum[all](R)` lists all; `enum[n](R)` at most n; `enum[n, desc, key](R)` / `asc` orders by a term
  and keeps the first n (`enum[2, desc, yield](Crop)` = Tomato, Squash). The key may be a symbol or a
  string: `enum[all, asc, crop](Crop)` lists in alphabetical order.
- The grader reads the rows as a set: their order is not part of the answer.
- A sequence (result of `enum` or `flatten`) takes only `pi` and `forget`. `sigma`, `enum`, `join`, … on
  a sequence fail (`must be an algebra value, given a sequence of tuples`). To keep working on rows,
  `forget(...)` them back into a relation, then `enum[all]` again at the end.
- `pi` is not defined on an unrestricted relation `omega[...](...)`: `pi[x](enum[all](omega[...](...)))`.
- `iterate` cannot list an attribute whose domain is unbounded, e.g. `omega[x int](...)` or
  `extend[x * 2 -> y](omega[x 0..3])` (`attribute y has domain int, which can't be enumerated`); gecode can.
  To compute on bounded values, list first: `X := forget(enum[all](omega[x 0..3]))` then `extend[x * 2 -> y](X)`.
- Don't output with `omega_db[...]`: its members must be given relations, not deferred ones.

## 4. Terms (conditions and computed values)

- Operators: `or` (loosest) `and` `not`, then `= < > <= >=`, then `+ -`, then `* / %`, unary `-`.
  There is no `!=` or `<>`: write `not (a = b)`.
- `<`, `>`, `<=`, `>=` work on **numbers only**: `sigma[crop < 'Pea](Crop)` is an error. (`enum`'s key still
  orders symbols and strings, section 3.) An int compares with a rat: `sigma[area > 7 / 2](Bed)`.
- `/` is exact: two ints give a rat (`8 / 3` prints `rat(8, 3)`); `x / 0` is `0`. `%` is remainder.
- `abs(x)`, `max(a, b)`, `min(a, b)` work on numbers.
- Literals: `3`, `2.5`, `rat(1, 3)`, `"text"`, `'Sym`, `'|Two words|`, `true`, `false`.
  A bool attribute can be the condition directly: `sigma[sunny](Bed)`; or `sigma[sunny = false](Bed)`.
- A term may only read attributes of its operand; a bare word that is not an attribute is an error
  (`reads (Legume), which are not attributes`).

## 5. Symbols and strings

- The header cell gives the type: `family symbol` holds symbols, `gardener string` holds strings.
  Data cells are written bare either way (`Legume`, `Ana Ruiz`); `""` is the empty string.
- In a program, a **symbol** is written with a quote: `'Legume`. If it contains a space or other
  characters: `'|Sweet Corn|`. A **string** is written in double quotes: `"Ana Ruiz"`.
- **Comparing a symbol with a string is an error, not false**: `sigma[family = "Legume"](Crop)` fails with
  `compares a symbol with a string: give both one type`. So does `note = crop` (string vs symbol attribute).
- An attribute that is a symbol on one side and a string on the other can't meet: a `join` on it fails
  (`cannot intersect symbol and string`), and a `union` fails (`headings differ`).
- There is no conversion function. Check the schema's header for each attribute's type before writing a literal.
- Symbols are case-sensitive: `'north` is not `'North`.

```rasso
-- example/ex02_symbols.rasso
-- symbols are written with a quote; '|...| when the value has a space
-- gives Bean, Pea and Sweet Corn
Crop := pi[crop, family](db_ref[Crop](D))
Extra := omega[crop symbol, family symbol]({
    <'|Sweet Corn|, 'Grass>,
    <'Okra, 'Mallow>
})
All := Crop union Extra
Rows := enum[all](sigma[family = 'Legume or crop = '|Sweet Corn|](All))
```

## 6. Relations

- `sigma[term](R)` filter; `pi[a, b](R)` project (duplicates vanish: relations are sets);
  `rho[a -> x](R)` rename; `extend[term -> name](R)` add a computed column.
- `extend[bed -> where](R)` copies an attribute under a new name; `extend['Raised -> kind](R)` adds a constant.
- `rho[a -> b, b -> a](R)` renames all at once, so a swap works.
- `R join S`: natural join on all shared attribute names (shared names must have compatible types), each
  kept once. `A join B join C` needs no parentheses.
  `R cross S`: product; fails if the headings share any attribute. `R join R` is just R.
- `union`, `except`, `intersect` need identical headings (`headings differ` otherwise).
- Precedence: `join`/`cross`/`lateral` bind tightest, then `intersect`, then `union`/`except`. Use parentheses.
- `L lateral R`: for each tuple of L, R evaluated with L's attributes as values; R must not have an
  attribute named like one of L's. Top-1 per row:
  `Bed lateral forget(enum[1, desc, yield](sigma[space <= area](Crop)))`.

## 7. Grouping: `gamma`

`gamma[group attrs][aggregate term -> name](R)`. The result has the group attributes plus `name`.

- **One aggregate per gamma.** `gamma[family][sum(yield) -> y, count(crop) -> n](C)` is a parse error.
  Compute each in its own gamma and `join` them on the group attributes.
- The aggregate term may combine aggregates: `gamma[family][sum(yield) / count(crop) -> avg](C)`.
- Outside an aggregate only group attributes may appear (`yield is not a grouping attribute and not inside an aggregate`).
- As a statement or in `enum`, the result needs `-> name` (`names no result`).
- Aggregates: `sum`, `count`, `min`, `max`, `all_different`, `bool_and`, `bool_or`.
- `count(a)` counts the **tuples** of the group, not distinct values of a (5 crops give `count(family)` = 5).
  For distinct values, project first: `gamma[][count(family) -> n](pi[family](C))`.
- `sum` over a relation sums its tuples, which are a set: `sum(space)` over `pi[space](C)` sums distinct spaces.
  Project only after deciding what must stay distinct.
- `gamma[]` (no group attributes) gives exactly **one row, even over an empty relation**:
  `count` → 0, `sum` → 0, `bool_and` → true, `bool_or` → false, `all_different` → true.
  `min` and `max` over an empty relation are an **error**, not a value: guard them.
- `gamma[g]` over an empty relation gives **no rows**; a group with no tuples does not exist.
  To report 0 for keys with no tuples, add them yourself:

```rasso
-- example/ex03_grouping.rasso
-- per bed: total gardener hours and number of gardeners; a bed nobody works gets 0 and 0
-- gives North 8 and 2, South 4 and 1, Shade 0 and 0
Bed := db_ref[Bed](D)
G := db_ref[Gardener](D)
Hours := gamma[bed][sum(hours) -> total](G)
People := gamma[bed][count(gardener) -> n](G)
Worked := Hours join People
Idle := extend[0 -> n](extend[0 -> total](pi[bed](Bed) except pi[bed](G)))
Rows := enum[all](Worked union Idle)
```

- Arg-max per group: aggregate, then join back (`example/ex10_best_per_family.rasso`):
  `Best := gamma[family][max(yield) -> yield](C)` then `enum[all](C join Best)`.

## 8. Pairs of rows

To compare each row of R with each other row, rename **every** attribute of a copy, cross, then filter:

```rasso
-- example/ex04_pairs.rasso
-- crops beaten by another crop: one needing no more space and yielding more
-- gives Squash beaten by Tomato, Pea by Pepper and by Bean, Bean by Pepper
Crop := pi[crop, space, yield](db_ref[Crop](D))
Other := rho[crop -> c2, space -> s2, yield -> y2](Crop)
Pairs := sigma[s2 <= space and y2 > yield](Crop cross Other)
Rows := enum[all](pi[crop, c2](Pairs))
```

- `Crop cross Crop` fails (headings share attributes); `Crop join Crop` is just Crop.
- To pair rows that share a value (same family), rename all attributes except the shared one and `join`;
  exclude a row paired with itself with `not (crop = other)`.
- Each unordered pair appears twice (a,b) and (b,a). Symbols can't be ordered with `<`; to keep one of each,
  compare a unique numeric attribute (`id < id2`), if there is one.
- Project first to just the attributes you need: fewer renames, smaller cross.

## 9. Solution sets: deciding values

```
U := omega_sol(Data, omega[x 0..1])          -- every way to give each Data tuple one value of x
S := sigma_sol[condition over U](U)          -- keep candidates where the condition holds
Best := enum_sol[1, desc, key over S](S)     -- the optimum (asc to minimise)
Rows := flatten[](Best)                      -- that solution as rows
```

- A **candidate** is Data with one decision tuple added to each row. Decision domains: a range `0..1`,
  a set `{'North, 'South, 'None}`, or `in R` for the values of a one-attribute relation
  (`omega[duty in pi[duty](Beds)]`). Decision attribute names must not clash with Data's
  (`Data and Decision share attributes`).
- **Inside a condition or a key, name the candidate by the solution set in the parentheses after it**: in
  `Cap := sigma_sol[gamma[...](U)](U)` that is `U`, and in `Best := enum_sol[1, desc, gamma[][...](Cap)](Cap)`
  it is `Cap`. Never the name being defined: `Cap := sigma_sol[...(Cap)...](U)` fails (`Cap is not a
  statement of this program, or not one above this`), and so does another solution set's name (`U names a
  solution set other than its operand`).
- **A condition must give exactly one row with one bool attribute.** Wrap per-group checks:
  `gamma[][bool_and(ok) -> ok](gamma[bed, area][sum(x * space) <= area -> ok](U))`.
  A condition with two attributes is refused at once; one with several rows fails when listed
  (`must give exactly one tuple`). Do not use a non-bool value as a condition.
- A condition may use `gamma`, `extend`, `sigma`, `join` (also with data relations) and `has_subset` over the
  candidate: `gamma[][count(crop) <= 3 -> ok](sigma[bed = 'North](U))` is fine. **The candidate can't be
  crossed with data** in a condition: `U cross Beds` is refused (`reads its candidate through cross, which is
  not yet implemented`), and so is a `sigma` over that cross, whose message names `sigma`. Join on a shared
  attribute instead (`U join Beds`), or decide 0/1 over `Data cross Choices` and multiply: `sum(x * space)`.
- Several conditions: chain `sigma_sol`s, one per rule.
- A per-group test may use any comparison: `gamma[crop][sum(x) = 1 -> ok](U)` gives each crop exactly one
  bed, on every backend.
- Group by any attribute that comes from data, also one joined in from a data relation:
  `gamma[family][sum(x) <= 1 -> ok](U join pi[crop, family](Crop))`, on the solvers too.
- `omega[x 0..1, y 0..1]` decides two attributes for each Data tuple.
- Data may be any relation, also a solution read back as rows: `omega_sol(forget(flatten[](Best)), omega[z 0..1])`.
- **Solver backends (gecode, cbc) cannot group by a decided attribute**
  (`cannot group by bed: its value depends on the assignment`); iterate can. Portable model: put the choice
  into the Data (`Crop cross Bed`) and decide `x 0..1` per pair; group by Data attributes only.
- `has_subset(R)` as the whole condition: the candidate contains every tuple of R (so an empty R keeps every candidate). **R must have every
  attribute of the candidate** (data and decision); its domains need only meet the candidate's, as a join's do
  (`x int` meets `x 0..1`), e.g.
  `sigma[crop = 'Tomato and bed = 'South](Crop cross Bed) cross omega[x 0..1]({<1>})`.
- The key is a relation over the candidate giving one value: `gamma[][sum(x * yield)](S)`
  (the `-> name` is optional there). It may join data on a decided attribute: `gamma[][sum(hours * area)](S join Beds)`.
  It may use `abs` and nest a `gamma`, on gecode too: `gamma[][abs(sum(x * space) - 3)](S)`, or the busiest
  bed's load, `gamma[][max(l)](gamma[bed][sum(x * space) -> l](S))`.
- The key is one value. To rank by two criteria in order, weight the first by more than the second can
  ever differ: fewest crops, then least space, is `gamma[][sum(x * (W + space))](S)` with W larger than the
  total space. (`list(...)` is not a key.)

It runs on iterate, gecode and cbc:

```rasso
-- example/ex05_plan.rasso
-- plant crops in sunny beds to maximise yield: each crop in at most one bed,
-- no bed holding more space than its area. x = 1 plants the crop in the bed.
-- gives total 24; three plans tie at 24, so which comes back depends on the backend
Crop := pi[crop, space, yield](db_ref[Crop](D))
Bed := pi[bed, area](sigma[sunny](db_ref[Bed](D)))
U := omega_sol(Crop cross Bed, omega[x 0..1])
Cap := sigma_sol[
    gamma[][bool_and(ok) -> ok](
        gamma[bed, area][sum(x * space) <= area -> ok](U)
    )](U)
Once := sigma_sol[
    gamma[][bool_and(ok) -> ok](gamma[crop][sum(x) <= 1 -> ok](Cap))](Cap)
Best := enum_sol[1, desc, gamma[][sum(x * yield)](Once)](Once)
Plan := sigma[x = 1](forget(flatten[](Best)))
Total := gamma[][sum(yield) -> total](Plan)
Rows := enum[all](pi[crop, bed](Plan) cross Total)
```

Assigning symbols, all different:

```rasso
-- example/ex07_assign.rasso
-- give each gardener a different bed; maximise hours * area
-- gives Ana Ruiz Shade, Ben Ode South, Chi Wu North, score 50: the one optimum
G := pi[gardener, hours](db_ref[Gardener](D))
Beds := rho[bed -> duty](pi[bed, area](db_ref[Bed](D)))
U := omega_sol(G, omega[duty in pi[duty](Beds)])
Distinct := sigma_sol[gamma[][all_different(duty) -> ok](U)](U)
Best := enum_sol[1, desc, gamma[][sum(hours * area)](Distinct join Beds)](
    Distinct
)
Chosen := forget(flatten[](Best)) join Beds
Score := gamma[][sum(hours * area) -> score](Chosen)
Rows := enum[all](pi[gardener, duty](Chosen) cross Score)
```

### Listing and counting solutions; backends

- `enum_sol[all](S)` lists every solution; `enum_sol[n](S)` up to n; `enum_sol[n, desc, key](S)` the n best.
- `flatten[k](cseq)` gives all listed solutions as rows, numbered 1, 2, … in a new attribute `k`.
  `flatten[](cseq)` (no rank) needs **at most one** candidate: use it only on `enum_sol[1...]`; on more it
  fails (`the sequence has more than one candidate`).
- Count solutions: `All := forget(flatten[k](enum_sol[all](S)))` then
  `enum[all](gamma[][count(k) -> n](pi[k](All)))` (project to `k` first, or you count rows, not solutions).
- No solution: `flatten[]` gives an empty relation (header only), not an error.
- Backends: `iterate` (reference; tries every candidate, so only small searches), `gecode` (lists and
  optimises), `cbc` (**only** `enum_sol[1, asc|desc, key]`: anything else fails with
  `backend cbc cannot enumerate ...; it can: optimise`).
- You do not know which backend will run your program. Pin it with a pragma line:
  `--# backend gecode` above the statements that list or count solutions (also `iterate`, `cbc`).
  It applies to the statements below it until the next `--# backend`.
  `--# epsilon 1e-5` sets a solver's tolerance (0 to 0.001); `--# epsilon default` resets it.
- Ties: several optimal solutions may exist; backends may return different ones.

## 10. Reading one solution back

- `flatten[](enum_sol[1, desc, key](S))` is the solution as rows: every Data attribute plus the decision.
- To filter or compute on it, `forget(...)` it first (sequences take only `pi`).
- 0/1 models: keep the chosen rows with `sigma[x = 1](forget(flatten[](Best)))`.
- Objective value: recompute the key's aggregate on the solution rows, with a name,
  `gamma[][sum(x * yield) -> total](forget(flatten[](Best)))`, and `cross` it onto the rows or return it alone.
- Ranked solutions with values: `gamma[rank][sum(x * yield) -> total](forget(flatten[rank](enum_sol[3, desc, key](S))))`
  (`example/ex09_top3.rasso`).

## Checklist

1. Every database relation read via `db_ref[ExactName](D)`; no statement named `D`; no statement used before its definition.
2. No reserved word (incl. `all`, `asc`, `desc`, `in`, `string`, `symbol`) as a statement name, attribute or `-> name`.
3. Last statement is `enum[...](...)` or `flatten[...](enum_sol[...](...))`; never a bare `sigma`/`pi`/`join`/`gamma`/`forget`/`sigma_sol`/`enum_sol`.
4. No `sigma`/`join`/`enum`/`gamma` applied to a sequence: `forget(...)` first.
5. Each literal matches its attribute's type: `'Sym` / `'|Two words|` for symbol, `"text"` for string; never compare symbol with string.
6. `< > <= >=` only on numbers; `not (a = b)` for inequality.
7. One aggregate per `gamma`, with `-> name`; multiple aggregates joined on the group attributes.
8. `count` counts tuples: project first for distinct counts. `min`/`max` never over a possibly empty relation. Missing groups added with `except` + `extend[0 -> ...]` when 0 is wanted.
9. Self-comparison: copy renamed on every attribute, then `cross` (or `join` on the shared one) and `sigma`.
10. Each `sigma_sol` condition gives one row with one bool attribute (`gamma[][bool_and(...) -> ok]`), names the candidate by the solution set in its parentheses (never the statement being defined), never crosses the candidate with data (join it instead).
11. No grouping by a decided attribute (decide 0/1 over `Data cross Choices` instead) unless pinned to iterate.
12. `has_subset(R)`: R has every attribute of the candidate.
13. `flatten[]` only on `enum_sol[1...]`; `flatten[k]` for more than one solution.
14. Listing/counting solutions: `--# backend gecode` (or iterate) above it; cbc only `enum_sol[1, asc|desc, key]`.
15. Counting solutions: `count(k)` over `pi[k](forget(flatten[k](enum_sol[all](S))))`.
16. Objective value recomputed with a named `gamma[]` on `forget(flatten[](Best))`.

## Appendix: the examples

The garden schema and data, and every example program, as the files of the folder `example/`, each under a heading naming its file.

### example/schema.md

````markdown
### Bed

| bed symbol | area int | sunny bool |
|------------|----------|------------|

### Crop

| crop symbol | family symbol | space int | yield int | note string |
|-------------|---------------|-----------|-----------|-------------|

### Gardener

| gardener string | bed symbol | hours int |
|-----------------|------------|-----------|

```rasso
-- a key: one area per bed
BedKey := sigma[n > 1](gamma[bed][count(area) -> n](Bed))
-- a foreign key: a gardener's bed is a bed
GardenerBed := pi[bed](Gardener) except pi[bed](Bed)
```
````

### example/data.md

```markdown
### Bed

| bed symbol | area int | sunny bool |
|------------|----------|------------|
| North      |        4 | true       |
| South      |        3 | true       |
| Shade      |        5 | false      |

### Crop

| crop symbol | family symbol | space int | yield int | note string    |
|-------------|---------------|-----------|-----------|----------------|
| Tomato      | Nightshade    |         2 |         9 | needs stakes   |
| Pepper      | Nightshade    |         1 |         4 | Tomato         |
| Bean        | Legume        |         1 |         3 | climbs         |
| Pea         | Legume        |         1 |         2 | early          |
| Squash      | Gourd         |         3 |         8 | sprawls        |

### Gardener

| gardener string | bed symbol | hours int |
|-----------------|------------|-----------|
| Ana Ruiz        | North      |         5 |
| Ben Ode         | North      |         3 |
| Chi Wu          | South      |         4 |
```

### example/ex01_rows.rasso

```rasso
-- example/ex01_rows.rasso
-- crops that need at least 2 units of space, as rows
-- gives Tomato and Squash
Crop := db_ref[Crop](D)
Big := sigma[space >= 2](Crop)
Rows := enum[all](Big)
```

### example/ex02_symbols.rasso

```rasso
-- example/ex02_symbols.rasso
-- symbols are written with a quote; '|...| when the value has a space
-- gives Bean, Pea and Sweet Corn
Crop := pi[crop, family](db_ref[Crop](D))
Extra := omega[crop symbol, family symbol]({
    <'|Sweet Corn|, 'Grass>,
    <'Okra, 'Mallow>
})
All := Crop union Extra
Rows := enum[all](sigma[family = 'Legume or crop = '|Sweet Corn|](All))
```

### example/ex03_grouping.rasso

```rasso
-- example/ex03_grouping.rasso
-- per bed: total gardener hours and number of gardeners; a bed nobody works gets 0 and 0
-- gives North 8 and 2, South 4 and 1, Shade 0 and 0
Bed := db_ref[Bed](D)
G := db_ref[Gardener](D)
Hours := gamma[bed][sum(hours) -> total](G)
People := gamma[bed][count(gardener) -> n](G)
Worked := Hours join People
Idle := extend[0 -> n](extend[0 -> total](pi[bed](Bed) except pi[bed](G)))
Rows := enum[all](Worked union Idle)
```

### example/ex04_pairs.rasso

```rasso
-- example/ex04_pairs.rasso
-- crops beaten by another crop: one needing no more space and yielding more
-- gives Squash beaten by Tomato, Pea by Pepper and by Bean, Bean by Pepper
Crop := pi[crop, space, yield](db_ref[Crop](D))
Other := rho[crop -> c2, space -> s2, yield -> y2](Crop)
Pairs := sigma[s2 <= space and y2 > yield](Crop cross Other)
Rows := enum[all](pi[crop, c2](Pairs))
```

### example/ex05_plan.rasso

```rasso
-- example/ex05_plan.rasso
-- plant crops in sunny beds to maximise yield: each crop in at most one bed,
-- no bed holding more space than its area. x = 1 plants the crop in the bed.
-- gives total 24; three plans tie at 24, so which comes back depends on the backend
Crop := pi[crop, space, yield](db_ref[Crop](D))
Bed := pi[bed, area](sigma[sunny](db_ref[Bed](D)))
U := omega_sol(Crop cross Bed, omega[x 0..1])
Cap := sigma_sol[
    gamma[][bool_and(ok) -> ok](
        gamma[bed, area][sum(x * space) <= area -> ok](U)
    )](U)
Once := sigma_sol[
    gamma[][bool_and(ok) -> ok](gamma[crop][sum(x) <= 1 -> ok](Cap))](Cap)
Best := enum_sol[1, desc, gamma[][sum(x * yield)](Once)](Once)
Plan := sigma[x = 1](forget(flatten[](Best)))
Total := gamma[][sum(yield) -> total](Plan)
Rows := enum[all](pi[crop, bed](Plan) cross Total)
```

### example/ex06_count.rasso

```rasso
--# backend gecode
-- how many feasible planting plans are there?
-- gives 121 plans (iterate, counting on its own, agrees)
Crop := pi[crop, space, yield](db_ref[Crop](D))
Bed := pi[bed, area](sigma[sunny](db_ref[Bed](D)))
U := omega_sol(Crop cross Bed, omega[x 0..1])
Cap := sigma_sol[
    gamma[][bool_and(ok) -> ok](
        gamma[bed, area][sum(x * space) <= area -> ok](U)
    )](U)
Once := sigma_sol[
    gamma[][bool_and(ok) -> ok](gamma[crop][sum(x) <= 1 -> ok](Cap))](Cap)
All := forget(flatten[k](enum_sol[all](Once)))
Rows := enum[all](gamma[][count(k) -> plans](pi[k](All)))
```

### example/ex07_assign.rasso

```rasso
-- example/ex07_assign.rasso
-- give each gardener a different bed; maximise hours * area
-- gives Ana Ruiz Shade, Ben Ode South, Chi Wu North, score 50: the one optimum
G := pi[gardener, hours](db_ref[Gardener](D))
Beds := rho[bed -> duty](pi[bed, area](db_ref[Bed](D)))
U := omega_sol(G, omega[duty in pi[duty](Beds)])
Distinct := sigma_sol[gamma[][all_different(duty) -> ok](U)](U)
Best := enum_sol[1, desc, gamma[][sum(hours * area)](Distinct join Beds)](
    Distinct
)
Chosen := forget(flatten[](Best)) join Beds
Score := gamma[][sum(hours * area) -> score](Chosen)
Rows := enum[all](pi[gardener, duty](Chosen) cross Score)
```

### example/ex08_pin.rasso

```rasso
-- the best plan that puts Tomato in South: has_subset with the candidate's whole heading
-- gives total 24 with Tomato in South; two plans tie, so which comes back depends on the backend
Crop := pi[crop, space, yield](db_ref[Crop](D))
Bed := pi[bed, area](sigma[sunny](db_ref[Bed](D)))
U := omega_sol(Crop cross Bed, omega[x 0..1])
Cap := sigma_sol[
    gamma[][bool_and(ok) -> ok](
        gamma[bed, area][sum(x * space) <= area -> ok](U)
    )](U)
Once := sigma_sol[
    gamma[][bool_and(ok) -> ok](gamma[crop][sum(x) <= 1 -> ok](Cap))](Cap)
Must := sigma[crop = 'Tomato and bed = 'South](Crop cross Bed)
    cross omega[x 0..1]({<1>})
Pinned := sigma_sol[has_subset(Must)](Once)
Best := enum_sol[1, desc, gamma[][sum(x * yield)](Pinned)](Pinned)
Rows := enum[all](pi[crop, bed](sigma[x = 1](forget(flatten[](Best)))))
```

### example/ex09_top3.rasso

```rasso
--# backend gecode
-- the three best plans, each with its rank and total yield
-- gives ranks 1, 2 and 3, each total 24: ex05's three tied plans
Crop := pi[crop, space, yield](db_ref[Crop](D))
Bed := pi[bed, area](sigma[sunny](db_ref[Bed](D)))
U := omega_sol(Crop cross Bed, omega[x 0..1])
Cap := sigma_sol[
    gamma[][bool_and(ok) -> ok](
        gamma[bed, area][sum(x * space) <= area -> ok](U)
    )](U)
Once := sigma_sol[
    gamma[][bool_and(ok) -> ok](gamma[crop][sum(x) <= 1 -> ok](Cap))](Cap)
Top := forget(
    flatten[rank](enum_sol[3, desc, gamma[][sum(x * yield)](Once)](Once))
)
Rows := enum[all](gamma[rank][sum(x * yield) -> total](Top))
```

### example/ex10_best_per_family.rasso

```rasso
-- the top-yield crop of each family: aggregate, then join back
-- gives Tomato (Nightshade, 9), Squash (Gourd, 8) and Bean (Legume, 3)
C := pi[crop, family, yield](db_ref[Crop](D))
Best := gamma[family][max(yield) -> yield](C)
Rows := enum[all](C join Best)
```

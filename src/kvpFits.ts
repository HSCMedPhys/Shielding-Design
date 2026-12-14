// Generated from the user-supplied fitting_parameters.xlsx, then checked against NCRP 147 Tables A.1 and C.1;
// four spreadsheet typos were corrected to the report's values (SPREADSHEET_CORRECTIONS, see data.test.ts).
// Archer fit parameters by tube potential:
//  - KVP_PRIMARY: primary-beam transmission at a single kVp (NCRP 147 Table A.1), 25–150 kVp.
//  - KVP_SECONDARY: secondary (scatter) transmission at a single kVp (NCRP 147 Table C.1).
//  - CT_SECONDARY: CT scanner secondary radiation, lead and concrete (NCRP 147 Figs. A.2, A.3; Simpkin 1991).
import type { Fit, MaterialId } from './ncrp147';

export interface KvpFit {
  kvp: number;
  fits: Partial<Record<MaterialId, Fit>>;
}

export const KVP_PRIMARY: KvpFit[] = [
  {
    kvp: 25,
    fits: {
      lead: { alpha: 49.52, beta: 194, gamma: 0.3037 },
      concrete: { alpha: 0.3904, beta: 1.645, gamma: 0.2757 },
      gypsum: { alpha: 0.1576, beta: 0.7175, gamma: 0.3048 },
      steel: { alpha: 9.364, beta: 41.25, gamma: 0.3202 },
      glass: { alpha: 0.3804, beta: 1.543, gamma: 0.2869 },
      wood: { alpha: 0.0223, beta: 0.0434, gamma: 0.1937 },
    },
  },
  {
    kvp: 30,
    fits: {
      lead: { alpha: 38.8, beta: 178, gamma: 0.3473 },
      concrete: { alpha: 0.3173, beta: 1.698, gamma: 0.3593 },
      gypsum: { alpha: 0.1208, beta: 0.7043, gamma: 0.3613 },
      steel: { alpha: 7.406, beta: 41.93, gamma: 0.3959 },
      glass: { alpha: 0.3061, beta: 1.599, gamma: 0.3693 },
      wood: { alpha: 0.02166, beta: 0.03966, gamma: 0.2843 },
    },
  },
  {
    kvp: 35,
    fits: {
      lead: { alpha: 29.55, beta: 164.7, gamma: 0.3948 },
      concrete: { alpha: 0.2528, beta: 1.807, gamma: 0.4648 },
      gypsum: { alpha: 0.08878, beta: 0.6988, gamma: 0.4245 },
      steel: { alpha: 5.716, beta: 43.41, gamma: 0.4857 },
      glass: { alpha: 0.2396, beta: 1.694, gamma: 0.4683 },
      wood: { alpha: 0.01901, beta: 0.03873, gamma: 0.3732 },
    },
  },
  {
    kvp: 40,
    fits: {
      concrete: { alpha: 0.1297, beta: 0.178, gamma: 0.2189 },
    },
  },
  {
    kvp: 45,
    fits: {
      concrete: { alpha: 0.1095, beta: 0.1741, gamma: 0.2269 },
    },
  },
  {
    kvp: 50,
    fits: {
      lead: { alpha: 8.801, beta: 27.28, gamma: 0.2957 },
      concrete: { alpha: 0.09032, beta: 0.1712, gamma: 0.2324 },
      gypsum: { alpha: 0.03883, beta: 0.0873, gamma: 0.5105 },
      steel: { alpha: 1.817, beta: 4.84, gamma: 0.4021 },
      glass: { alpha: 0.09721, beta: 0.1799, gamma: 0.4912 },
      wood: { alpha: 0.01076, beta: 0.001862, gamma: 1.17 },
    },
  },
  {
    kvp: 55,
    fits: {
      lead: { alpha: 7.839, beta: 25.92, gamma: 0.3499 },
      concrete: { alpha: 0.07422, beta: 0.1697, gamma: 0.2454 },
      gypsum: { alpha: 0.03419, beta: 0.08315, gamma: 0.5606 },
      steel: { alpha: 1.493, beta: 4.515, gamma: 0.4293 },
      glass: { alpha: 0.08552, beta: 0.1661, gamma: 0.5112 },
      wood: { alpha: 0.01012, beta: 0.001404, gamma: 1.269 },
    },
  },
  {
    kvp: 60,
    fits: {
      lead: { alpha: 6.951, beta: 24.89, gamma: 0.4198 },
      concrete: { alpha: 0.06251, beta: 0.1692, gamma: 0.2733 },
      gypsum: { alpha: 0.02985, beta: 0.07961, gamma: 0.6169 },
      steel: { alpha: 1.183, beta: 4.219, gamma: 0.4571 },
      glass: { alpha: 0.07452, beta: 0.1539, gamma: 0.5304 },
      wood: { alpha: 0.009512, beta: 0.0009672, gamma: 1.333 },
    },
  },
  {
    kvp: 65,
    fits: {
      lead: { alpha: 6.13, beta: 24.09, gamma: 0.5019 },
      concrete: { alpha: 0.05528, beta: 0.1696, gamma: 0.3217 },
      gypsum: { alpha: 0.02609, beta: 0.07597, gamma: 0.6756 },
      steel: { alpha: 0.9172, beta: 3.982, gamma: 0.4922 },
      glass: { alpha: 0.06514, beta: 0.1443, gamma: 0.5582 },
      wood: { alpha: 0.00899, beta: 0.000647, gamma: 1.353 },
    },
  },
  {
    kvp: 70,
    fits: {
      lead: { alpha: 5.369, beta: 23.49, gamma: 0.5881 },
      concrete: { alpha: 0.05087, beta: 0.1696, gamma: 0.3847 },
      gypsum: { alpha: 0.02302, beta: 0.07163, gamma: 0.7299 },
      steel: { alpha: 0.7149, beta: 3.798, gamma: 0.5378 },
      glass: { alpha: 0.05791, beta: 0.1357, gamma: 0.5967 },
      wood: { alpha: 0.00855, beta: 0.000539, gamma: 1.194 },
    },
  },
  {
    kvp: 75,
    fits: {
      lead: { alpha: 4.666, beta: 22.69, gamma: 0.6618 },
      concrete: { alpha: 0.04797, beta: 0.1663, gamma: 0.4492 },
      gypsum: { alpha: 0.02066, beta: 0.06649, gamma: 0.775 },
      steel: { alpha: 0.5793, beta: 3.629, gamma: 0.5908 },
      glass: { alpha: 0.05291, beta: 0.128, gamma: 0.6478 },
      wood: { alpha: 0.008203, beta: 0.0006421, gamma: 1.062 },
    },
  },
  {
    kvp: 80,
    fits: {
      lead: { alpha: 4.04, beta: 21.69, gamma: 0.7187 },
      concrete: { alpha: 0.04583, beta: 0.1549, gamma: 0.4926 },
      gypsum: { alpha: 0.01886, beta: 0.06093, gamma: 0.8103 },
      steel: { alpha: 0.4921, beta: 3.428, gamma: 0.6427 },
      glass: { alpha: 0.04955, beta: 0.1208, gamma: 0.7097 },
      wood: { alpha: 0.007903, beta: 0.000864, gamma: 0.9703 },
    },
  },
  {
    kvp: 85,
    fits: {
      lead: { alpha: 3.504, beta: 20.37, gamma: 0.755 },
      concrete: { alpha: 0.04398, beta: 0.1348, gamma: 0.4943 },
      gypsum: { alpha: 0.01746, beta: 0.05558, gamma: 0.8392 },
      steel: { alpha: 0.4355, beta: 3.178, gamma: 0.6861 },
      glass: { alpha: 0.04721, beta: 0.114, gamma: 0.7786 },
      wood: { alpha: 0.007686, beta: 0.001056, gamma: 1.015 },
    },
  },
  {
    kvp: 90,
    fits: {
      lead: { alpha: 3.067, beta: 18.83, gamma: 0.7726 },
      concrete: { alpha: 0.04228, beta: 0.1137, gamma: 0.469 },
      gypsum: { alpha: 0.01633, beta: 0.05039, gamma: 0.8585 },
      steel: { alpha: 0.3971, beta: 2.913, gamma: 0.7204 },
      glass: { alpha: 0.0455, beta: 0.1077, gamma: 0.8522 },
      wood: { alpha: 0.007511, beta: 0.001159, gamma: 1.081 },
    },
  },
  {
    kvp: 95,
    fits: {
      lead: { alpha: 2.731, beta: 17.07, gamma: 0.7714 },
      concrete: { alpha: 0.04068, beta: 0.09705, gamma: 0.4406 },
      gypsum: { alpha: 0.01543, beta: 0.04571, gamma: 0.8763 },
      steel: { alpha: 0.3681, beta: 2.654, gamma: 0.7461 },
      glass: { alpha: 0.0441, beta: 0.1013, gamma: 0.9222 },
      wood: { alpha: 0.007345, beta: 0.001133, gamma: 1.116 },
    },
  },
  {
    kvp: 100,
    fits: {
      lead: { alpha: 2.5, beta: 15.28, gamma: 0.7557 },
      concrete: { alpha: 0.03925, beta: 0.08567, gamma: 0.4273 },
      gypsum: { alpha: 0.01466, beta: 0.04171, gamma: 0.8939 },
      steel: { alpha: 0.3415, beta: 2.42, gamma: 0.7645 },
      glass: { alpha: 0.04278, beta: 0.09466, gamma: 0.9791 },
      wood: { alpha: 0.00723, beta: 0.0009343, gamma: 1.309 },
    },
  },
  {
    kvp: 105,
    fits: {
      lead: { alpha: 2.364, beta: 13.41, gamma: 0.7239 },
      concrete: { alpha: 0.03808, beta: 0.07862, gamma: 0.4394 },
      gypsum: { alpha: 0.01397, beta: 0.03815, gamma: 0.908 },
      steel: { alpha: 0.3135, beta: 2.227, gamma: 0.7788 },
      glass: { alpha: 0.04143, beta: 0.08751, gamma: 1.014 },
      wood: { alpha: 0.00705, beta: 0.0006199, gamma: 1.365 },
    },
  },
  {
    kvp: 110,
    fits: {
      lead: { alpha: 2.296, beta: 11.7, gamma: 0.6827 },
      concrete: { alpha: 0.03715, beta: 0.07436, gamma: 0.4752 },
      gypsum: { alpha: 0.01336, beta: 0.03521, gamma: 0.9244 },
      steel: { alpha: 0.2849, beta: 2.061, gamma: 0.7897 },
      glass: { alpha: 0.04008, beta: 0.08047, gamma: 1.03 },
      wood: { alpha: 0.006921, beta: 0.0001976, gamma: 3.309 },
    },
  },
  {
    kvp: 115,
    fits: {
      lead: { alpha: 2.265, beta: 10.21, gamma: 0.6363 },
      concrete: { alpha: 0.03636, beta: 0.07201, gamma: 0.5319 },
      gypsum: { alpha: 0.01283, beta: 0.03271, gamma: 0.9423 },
      steel: { alpha: 0.2579, beta: 1.922, gamma: 0.8008 },
      glass: { alpha: 0.03878, beta: 0.07394, gamma: 1.033 },
      wood: { alpha: 0.006864, beta: -0.0003908, gamma: 0.6469 },
    },
  },
  {
    kvp: 120,
    fits: {
      lead: { alpha: 2.246, beta: 8.95, gamma: 0.5873 },
      concrete: { alpha: 0.03566, beta: 0.07109, gamma: 0.6073 },
      gypsum: { alpha: 0.01235, beta: 0.03047, gamma: 0.9566 },
      steel: { alpha: 0.2336, beta: 1.797, gamma: 0.8116 },
      glass: { alpha: 0.03758, beta: 0.06808, gamma: 1.031 },
      wood: { alpha: 0.006726, beta: -0.0008308, gamma: 1.006 },
    },
  },
  {
    kvp: 125,
    fits: {
      lead: { alpha: 2.219, beta: 7.923, gamma: 0.5386 },
      concrete: { alpha: 0.03502, beta: 0.07113, gamma: 0.6974 },
      gypsum: { alpha: 0.01192, beta: 0.02863, gamma: 0.9684 },
      steel: { alpha: 0.213, beta: 1.677, gamma: 0.8217 },
      glass: { alpha: 0.03652, beta: 0.06304, gamma: 1.031 },
      wood: { alpha: 0.006584, beta: -0.001214, gamma: 1.192 },
    },
  },
  {
    kvp: 130,
    fits: {
      lead: { alpha: 2.17, beta: 7.094, gamma: 0.4909 },
      concrete: { alpha: 0.03445, beta: 0.0716, gamma: 0.7969 },
      gypsum: { alpha: 0.01155, beta: 0.02702, gamma: 0.9802 },
      steel: { alpha: 0.1969, beta: 1.557, gamma: 0.8309 },
      glass: { alpha: 0.03561, beta: 0.05874, gamma: 1.037 },
      wood: { alpha: 0.006472, beta: -0.001539, gamma: 1.285 },
    },
  },
  {
    kvp: 135,
    fits: {
      lead: { alpha: 2.102, beta: 6.45, gamma: 0.4469 },
      concrete: { alpha: 0.03394, beta: 0.07263, gamma: 0.9099 },
      gypsum: { alpha: 0.01122, beta: 0.02561, gamma: 0.9901 },
      steel: { alpha: 0.1838, beta: 1.44, gamma: 0.8391 },
      glass: { alpha: 0.03481, beta: 0.05519, gamma: 1.049 },
      wood: { alpha: 0.006306, beta: -0.001731, gamma: 1.465 },
    },
  },
  {
    kvp: 140,
    fits: {
      lead: { alpha: 2.009, beta: 5.916, gamma: 0.4018 },
      concrete: { alpha: 0.03345, beta: 0.07476, gamma: 1.047 },
      gypsum: { alpha: 0.01088, beta: 0.02436, gamma: 0.9964 },
      steel: { alpha: 0.1724, beta: 1.328, gamma: 0.8458 },
      glass: { alpha: 0.03407, beta: 0.05145, gamma: 1.057 },
      wood: { alpha: 0.006191, beta: -0.001849, gamma: 1.53 },
    },
  },
  {
    kvp: 145,
    fits: {
      lead: { alpha: 1.895, beta: 5.498, gamma: 0.358 },
      concrete: { alpha: 0.03296, beta: 0.07875, gamma: 1.224 },
      gypsum: { alpha: 0.01056, beta: 0.02313, gamma: 0.9987 },
      steel: { alpha: 0.1616, beta: 1.225, gamma: 0.8519 },
      glass: { alpha: 0.03336, beta: 0.04795, gamma: 1.063 },
      wood: { alpha: 0.006115, beta: -0.001869, gamma: 1.498 },
    },
  },
  {
    kvp: 150,
    fits: {
      lead: { alpha: 1.757, beta: 5.177, gamma: 0.3156 },
      concrete: { alpha: 0.03243, beta: 0.08599, gamma: 1.467 },
      gypsum: { alpha: 0.0103, beta: 0.02198, gamma: 1.013 },
      steel: { alpha: 0.1501, beta: 1.132, gamma: 0.8566 },
      glass: { alpha: 0.03266, beta: 0.04491, gamma: 1.073 },
      wood: { alpha: 0.00602, beta: -0.001752, gamma: 1.483 },
    },
  },
];

export const KVP_SECONDARY: KvpFit[] = [
  {
    kvp: 30,
    fits: {
      lead: { alpha: 38.79, beta: 180, gamma: 0.356 },
      concrete: { alpha: 0.3174, beta: 1.725, gamma: 0.3705 },
      gypsum: { alpha: 0.1198, beta: 0.7137, gamma: 0.3703 },
      steel: { alpha: 7.408, beta: 42.49, gamma: 0.4061 },
      glass: { alpha: 0.306, beta: 1.62, gamma: 0.3793 },
      wood: { alpha: 0.02159, beta: 0.03971, gamma: 0.2852 },
    },
  },
  {
    kvp: 50,
    fits: {
      lead: { alpha: 8.801, beta: 27.28, gamma: 0.2957 },
      concrete: { alpha: 0.0903, beta: 0.1712, gamma: 0.2324 },
      gypsum: { alpha: 0.0388, beta: 0.0873, gamma: 0.5105 },
      steel: { alpha: 1.817, beta: 4.84, gamma: 0.4021 },
      glass: { alpha: 0.09721, beta: 0.1799, gamma: 0.4912 },
      wood: { alpha: 0.01076, beta: 0.001862, gamma: 1.17 },
    },
  },
  {
    kvp: 70,
    fits: {
      lead: { alpha: 5.369, beta: 23.49, gamma: 0.5883 },
      concrete: { alpha: 0.0509, beta: 0.1697, gamma: 0.3849 },
      gypsum: { alpha: 0.023, beta: 0.0716, gamma: 0.73 },
      steel: { alpha: 0.7149, beta: 3.798, gamma: 0.5381 },
      glass: { alpha: 0.05791, beta: 0.1357, gamma: 0.5968 },
      wood: { alpha: 0.00855, beta: 0.000539, gamma: 1.194 },
    },
  },
  {
    kvp: 100,
    fits: {
      lead: { alpha: 2.507, beta: 15.33, gamma: 0.9124 },
      concrete: { alpha: 0.0395, beta: 0.0844, gamma: 0.5191 },
      gypsum: { alpha: 0.0147, beta: 0.04, gamma: 0.9752 },
      steel: { alpha: 0.3424, beta: 2.456, gamma: 0.9388 },
      glass: { alpha: 0.04279, beta: 0.08948, gamma: 1.029 },
      wood: { alpha: 0.00723, beta: 0.000894, gamma: 1.316 },
    },
  },
  {
    kvp: 125,
    fits: {
      lead: { alpha: 2.233, beta: 7.888, gamma: 0.7295 },
      concrete: { alpha: 0.0351, beta: 0.066, gamma: 0.7832 },
      gypsum: { alpha: 0.012, beta: 0.0267, gamma: 1.079 },
      steel: { alpha: 0.2138, beta: 1.69, gamma: 1.086 },
      glass: { alpha: 0.03654, beta: 0.0579, gamma: 1.093 },
      wood: { alpha: 0.006587, beta: -0.00114, gamma: 1.172 },
    },
  },
  {
    kvp: 150,
    fits: {
      lead: { alpha: 1.791, beta: 5.478, gamma: 0.5678 },
      concrete: { alpha: 0.0324, beta: 0.0775, gamma: 1.566 },
      gypsum: { alpha: 0.0104, beta: 0.0202, gamma: 1.135 },
      steel: { alpha: 0.1511, beta: 1.124, gamma: 1.151 },
      glass: { alpha: 0.03267, beta: 0.04074, gamma: 1.134 },
      wood: { alpha: 0.006027, beta: -0.00163, gamma: 1.44 },
    },
  },
];

/** CT scanner secondary radiation (NCRP 147 Fig. A.2 lead, Fig. A.3 concrete; refit from Simpkin 1991). */
export const CT_SECONDARY: KvpFit[] = [
  {
    kvp: 120,
    fits: {
      lead: { alpha: 2.246, beta: 5.73, gamma: 0.547 },
      concrete: { alpha: 0.0383, beta: 0.0142, gamma: 0.658 },
    },
  },
  {
    kvp: 140,
    fits: {
      lead: { alpha: 2.009, beta: 3.99, gamma: 0.342 },
      concrete: { alpha: 0.0336, beta: 0.0122, gamma: 0.519 },
    },
  },
];

// Data behind the CoreLink case study (CoreLinkStudy.tsx).

/**
 * Adafruit GFX "classic" 5×7 font (glcdfont.c), printable ASCII 32–126:
 * five column bytes per glyph, bit 0 at the top. The console firmware draws
 * every OLED page with this font, so the in-browser console uses it too.
 * From Adafruit-GFX-Library, used under its licence:
 *
 * Software License Agreement (BSD License)
 *
 * Copyright (c) 2012 Adafruit Industries.  All rights reserved.
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * - Redistributions of source code must retain the above copyright notice,
 *   this list of conditions and the following disclaimer.
 * - Redistributions in binary form must reproduce the above copyright notice,
 *   this list of conditions and the following disclaimer in the documentation
 *   and/or other materials provided with the distribution.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
 * AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
 * IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
 * ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE
 * LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
 * CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
 * SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
 * INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
 * CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
 * ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
 * POSSIBILITY OF SUCH DAMAGE.
 */
export const GLCD_FONT_ASCII =
  "000000000000005f00000007000700147f147f14242a7f2a12231308646236495620500008070300001c224100004122" +
  "1c002a1c7f1c2a08083e080800807030000808080808000060600020100804023e5149453e00427f4000724949494621" +
  "41494d331814127f1027454545393c4a49493141211109073649494936464949291e0000140000004034000000081422" +
  "411414141414004122140802015909063e415d594e7c1211127c7f494949363e414141227f4141413e7f494949417f09" +
  "0909013e414151737f0808087f00417f41002040413f017f081422417f404040407f021c027f7f0408107f3e4141413e" +
  "7f090909063e4151215e7f09192946264949493203017f01033f4040403f1f2040201f3f4038403f6314081463030478" +
  "04036159494d43007f4141410204081020004141417f04020102044040404040000307080020545478407f2844443838" +
  "44444428384444287f385454541800087e090218a4a49c787f0804047800447d40002040403d007f1028440000417f40" +
  "007c047804787c080404783844444438fc1824241818242418fc7c08040408485454542404043f44243c4040207c1c20" +
  "40201c3c4030403c44281028444c9090907c4464544c440008364100000077000000413608000201020402";

export type TrendState = 0 | 1 | 2; // steady · rising · falling (as logged)

export interface FieldTestDay {
  /** full-spectrum light per 15-minute sample, lux */
  lux: number[];
  /** weather-trend index per sample */
  trend: TrendState[];
}

/**
 * The two 24-hour field tests from the final report (Figs 5, 6, 8 and 10).
 * Recovered from the report's vector plots by fitting each axis to its tick
 * labels, so every point is a logged sample, read back to 3 significant
 * figures. Sample 0 is 3:00 pm for the sunny day and midnight for the rainy
 * day; samples are 15 minutes apart.
 */
export const FIELD_TEST: Record<"sunny" | "rainy", FieldTestDay> = {
  sunny: {
    lux: [36100, 4300, 53100, 8650, 35600, 13200, 12100, 2200, 1730, 12000, 6070, 1880, 403, 404, 20, 15, 15, 15, 14, 15, 15, 15, 15, 14, 15, 15, 14, 15, 14, 14, 15, 14, 15, 14, 15, 14, 13, 13, 13, 312, 325, 318, 315, 239, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 10, 11, 10, 11, 12, 21.9, 205, 1230, 3240, 12600, 11400, 13400, 16800, 19900, 24300, 28100, 31100, 37100, 46300, 60900, 60900, 60900, 60900, 60900, 60900, 60900, 60900, 60900, 40000, 60900, 60900, 60900, 60900, 60900, 60900, 60900, 60900, 22300, 19500, 18900, 12200, 14900, 9810, 9180, 8070, 7540, 8000],
    trend: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  rainy: {
    lux: [232, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 13, 14, 14, 24.9, 159, 990, 2830, 6490, 10400, 12500, 17400, 19500, 35000, 34700, 40800, 30600, 29600, 50600, 60900, 60900, 60900, 44700, 53100, 60900, 43800, 60900, 44000, 12300, 22000, 28600, 38500, 29200, 17000, 11400, 8000, 22900, 24600, 16400, 29400, 10800, 21700, 30000, 28000, 20100, 20700, 6920, 21500, 13700, 6440, 12200, 5040, 2580, 2150, 619, 290, 242, 249, 255, 249, 251, 240, 235, 235, 237, 237, 17, 235, 250, 250, 248, 246, 247, 246, 248, 247, 250, 32.8, 251, 240, 228],
    trend: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
};

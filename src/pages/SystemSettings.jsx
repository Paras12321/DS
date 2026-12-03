import React, { useState } from 'react';
import { useWms } from '../context/WmsContext';

export const SystemSettings = () => {
  const { settings, updateSettings, resetToMockDefaults } = useWms();

  const [formState, setFormState] = useState({
    vuiWeights: { ...settings.vuiWeights },
    thresholds: { ...settings.thresholds },
    imageQuality: { ...settings.imageQuality },
  });

  const [saveSuccess, setSaveSuccess] = useState(false);

  const handleWeightChange = (key, value) => {
    setFormState((prev) => ({
      ...prev,
      vuiWeights: {
        ...prev.vuiWeights,
        [key]: parseFloat(value),
      },
    }));
  };

  const handleThresholdChange = (key, value) => {
    setFormState((prev) => ({
      ...prev,
      thresholds: {
        ...prev.thresholds,
        [key]: Math.max(0, parseInt(value, 10) || 0),
      },
    }));
  };

  const handleQualityChange = (key, value) => {
    setFormState((prev) => ({
      ...prev,
      imageQuality: {
        ...prev.imageQuality,
        [key]: parseFloat(value),
      },
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    updateSettings(formState);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 2500);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Settings</h1>
          <p className="text-sm text-slate-500">
            Configure VUI weights, category unit bounds, and image quality checks
          </p>
        </div>

        <div className="flex items-center gap-2">
          {saveSuccess && (
            <span className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded border border-emerald-200">
              Saved
            </span>
          )}
          <button
            onClick={handleSubmit}
            className="px-3.5 py-2 rounded-md bg-blue-600 text-white text-xs font-medium cursor-pointer"
          >
            Save Settings
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="bg-white rounded-lg border border-slate-200 p-5">
          <h3 className="text-sm font-medium text-slate-900 mb-1">VUI Weights</h3>
          <p className="text-xs text-slate-500 mb-4 font-mono">
            VUI = min(1.0, wc·C + wa·A + wv·V + wt·T_age)
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              ['wc', 'Cancellation weight (wc)'],
              ['wa', 'Manual adjustment weight (wa)'],
              ['wv', 'Mismatch history weight (wv)'],
              ['wt', 'Age decay weight (wt)'],
            ].map(([key, label]) => (
              <div key={key} className="p-3 rounded-md bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-medium text-slate-700">{label}</label>
                  <span className="font-mono text-xs text-slate-800">
                    {formState.vuiWeights[key].toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.0"
                  max="1.0"
                  step="0.05"
                  value={formState.vuiWeights[key]}
                  onChange={(e) => handleWeightChange(key, e.target.value)}
                  className="w-full accent-blue-600 cursor-pointer"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-5">
          <h3 className="text-sm font-medium text-slate-900 mb-3">Category Unit Thresholds</h3>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">EMPTY</label>
              <input
                type="number"
                disabled
                value={0}
                className="w-full text-xs bg-slate-200 text-slate-600 font-mono p-2 rounded border border-slate-200"
              />
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">VERY_LOW max</label>
              <input
                type="number"
                min="1"
                value={formState.thresholds.VERY_LOW}
                onChange={(e) => handleThresholdChange('VERY_LOW', e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 font-mono p-2 rounded"
              />
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">LOW max</label>
              <input
                type="number"
                min={formState.thresholds.VERY_LOW + 1}
                value={formState.thresholds.LOW}
                onChange={(e) => handleThresholdChange('LOW', e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 font-mono p-2 rounded"
              />
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">MEDIUM max</label>
              <input
                type="number"
                min={formState.thresholds.LOW + 1}
                value={formState.thresholds.MEDIUM}
                onChange={(e) => handleThresholdChange('MEDIUM', e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 font-mono p-2 rounded"
              />
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">HIGH min</label>
              <input
                type="text"
                disabled
                value={`>= ${formState.thresholds.MEDIUM + 1}`}
                className="w-full text-xs bg-slate-200 text-slate-700 font-mono p-2 rounded border border-slate-200"
              />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-5">
          <h3 className="text-sm font-medium text-slate-900 mb-3">Image Quality Limits</h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">Max retries</label>
              <input
                type="number"
                min="1"
                max="5"
                value={formState.imageQuality.maxRetries}
                onChange={(e) => handleQualityChange('maxRetries', e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 font-mono p-2 rounded"
              />
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Min Laplacian blur
              </label>
              <input
                type="number"
                step="1"
                min="40"
                max="200"
                value={formState.imageQuality.minLaplacianBlur}
                onChange={(e) => handleQualityChange('minLaplacianBlur', e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 font-mono p-2 rounded"
              />
            </div>

            <div className="p-3 rounded-md bg-slate-50 border border-slate-200">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Max verification age (hrs)
              </label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="24"
                value={formState.imageQuality.maxVerificationAgeHours}
                onChange={(e) => handleQualityChange('maxVerificationAgeHours', e.target.value)}
                className="w-full text-xs bg-white border border-slate-300 font-mono p-2 rounded"
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={resetToMockDefaults}
            className="px-3.5 py-2 rounded-md bg-white text-slate-600 text-xs font-medium border border-slate-300 cursor-pointer"
          >
            Reset Defaults
          </button>

          <button
            type="submit"
            className="px-4 py-2 rounded-md bg-blue-600 text-white text-xs font-medium cursor-pointer"
          >
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
};

import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { useTranslations } from 'use-intl';

import type { SellCatalog } from '@celis/selling/catalog';
import type { Field } from '@celis/selling/form';
import { hasContent, STEPS } from '@celis/selling/machine';
import type { SellState, Step } from '@celis/selling/machine';

import { AboveKeyboard } from '../components/above-keyboard';
import { Button } from '../components/button';
import { Text } from '../components/text';
import { colors, radii, space } from '../theme';

import { SellingProvider } from './context';
import { OutcomeScreen } from './outcome';
import { DataQuestion, KeptDraft, Progress, Refusal } from './panels';
import { PhotosStep } from './photos-step';
import { ReviewStep } from './review-step';
import { CategoryStep, ContactStep, DetailsStep, LocationStep, PriceStep } from './steps';

import type { OpenDraft } from './host';
import type { ComponentRef } from 'react';

const isSending = ({ publishing: { status } }: SellState) =>
  status === 'waiting' || status === 'sending';

/** An online listing opens at the review, and "back" leaves it from there. */
const canGoBack = ({ step, isFixing, mode }: SellState) =>
  isFixing || (step !== 'photos' && (step !== 'review' || mode === 'new'));

/** The group that holds the chosen category, if any. */
const groupOf = (state: SellState, catalog: SellCatalog) =>
  catalog.pathTo(state.form.categoryId).at(-2)?.id ?? null;

interface Props {
  draft: OpenDraft;
  catalog: SellCatalog;
  /** Closes this draft, whose result was seen. */
  onSeen: () => void;
  onAnother: () => void;
  onDiscarded: () => void;
}

/** The steps of one draft. Everything it knows is in the draft: the screen can go at any time. */
export function Flow({ draft, catalog, onSeen, onAnother, onDiscarded }: Props) {
  const t = useTranslations('sell');
  const { controller } = draft;
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const { step, mode, isFixing, publishing } = state;
  const [openGroup, setOpenGroup] = useState(() => groupOf(state, catalog));
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const places = useRef(new Map<Field, number>());
  const stepTop = useRef(0);

  const isOver = publishing.status === 'done';
  const isLocked = isSending(state);
  const canClose = step === 'category' && openGroup !== null && !isLocked && !isOver;
  const canReturn = canGoBack(state) && !isLocked && !isOver;
  const closeGroup = useCallback(() => {
    setOpenGroup((id) => (id === null ? null : (catalog.pathTo(id).at(-2)?.id ?? null)));
  }, [catalog]);

  // Android's back button: out of a group, to the step before, and only then out of the flow. While
  // it is being sent, it leaves as well: sending goes on without this screen.
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (canClose) closeGroup();
        else if (canReturn) controller.dispatch({ type: 'wentBack' });
        else return false;
        return true;
      });
      return () => {
        subscription.remove();
      };
    }, [canClose, canReturn, closeGroup, controller]),
  );
  // The newest one, without running the effect below again: that would count as leaving.
  const seen = useRef(onSeen);
  useEffect(() => {
    seen.current = onSeen;
  }, [onSeen]);
  // Leaving the screen: nothing typed may be lost, and a result was seen.
  useFocusEffect(
    useCallback(
      () => () => {
        controller.flush();
        if (controller.getState().publishing.status === 'done') seen.current();
      },
      [controller],
    ),
  );

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  if (publishing.status === 'done') {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <OutcomeScreen outcome={publishing.outcome} onAnother={onAnother} />
      </ScrollView>
    );
  }

  const goOn = () => {
    controller.dispatch(step === 'review' ? { type: 'publishAsked' } : { type: 'wentOn' });
    const now = controller.getState();
    if (now.step !== step) return;
    // To the first field with a problem.
    const tops = now.problems.flatMap(({ field }) => places.current.get(field) ?? []);
    if (tops.length > 0) {
      scroll.current?.scrollTo({ y: stepTop.current + Math.min(...tops), animated: true });
    }
  };

  return (
    <SellingProvider
      value={{
        draft,
        state,
        catalog,
        onPlaced: (field, y) => {
          places.current.set(field, y);
        },
      }}
    >
      <AboveKeyboard>
        <ScrollView
          ref={scroll}
          testID={`step-${step}`}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <StepTitle state={state} />
          {draft.isKept && !isLocked && hasContent(state) && mode === 'new' && (
            <KeptDraft onDiscarded={onDiscarded} />
          )}
          <DataQuestion />
          <View
            style={styles.step}
            onLayout={({ nativeEvent }) => {
              stepTop.current = nativeEvent.layout.y;
            }}
          >
            {step === 'photos' && <PhotosStep />}
            {step === 'category' && (
              <CategoryStep openId={openGroup} onOpen={setOpenGroup} onChosen={goOn} />
            )}
            {step === 'details' && <DetailsStep />}
            {step === 'price' && <PriceStep />}
            {step === 'location' && <LocationStep />}
            {step === 'contact' && <ContactStep />}
            {step === 'review' && <ReviewStep isLocked={isLocked} />}
          </View>
          {isLocked && <Progress />}
          {publishing.status === 'failed' && <Refusal {...publishing} />}
          {!isLocked && (
            <View style={styles.buttons}>
              {canReturn && (
                <Button
                  testID="back"
                  variant="secondary"
                  title={t('back')}
                  onPress={() => {
                    controller.dispatch({ type: 'wentBack' });
                  }}
                />
              )}
              <View style={styles.wide}>
                <Button
                  testID={step === 'review' ? 'publish' : 'next'}
                  title={
                    step === 'review'
                      ? t(mode === 'edit' ? 'saveChanges' : 'publish')
                      : t(isFixing ? 'done' : 'next')
                  }
                  onPress={goOn}
                />
              </View>
            </View>
          )}
          <SavedText state={state} />
        </ScrollView>
      </AboveKeyboard>
    </SellingProvider>
  );
}

function StepTitle({ state: { step, mode, isFixing } }: { state: SellState }) {
  const t = useTranslations('sell');
  const number = STEPS.indexOf(step) + 1;
  const isCounted = mode === 'new' && !isFixing;
  return (
    <View style={styles.title}>
      <Text size="sm" color="inkMuted">
        {t(mode === 'edit' ? 'editTitle' : 'title')}
        {isCounted && ` · ${t('step', { number, count: STEPS.length })}`}
      </Text>
      <Text size="xl" weight="bold" accessibilityRole="header">
        {t(`steps.${step}`)}
      </Text>
      {mode === 'new' && <StepBar step={step} />}
    </View>
  );
}

function StepBar({ step }: { step: Step }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.bar}
    >
      {STEPS.map((one, i) => (
        <View key={one} style={[styles.part, i <= STEPS.indexOf(step) && styles.partDone]} />
      ))}
    </View>
  );
}

function SavedText({ state }: { state: SellState }) {
  const t = useTranslations('sell');
  if (state.mode === 'edit' || isSending(state) || !hasContent(state)) return null;
  const isAllSent = state.photos.every(({ status }) => status === 'ready');
  const key =
    state.saving === 'saving'
      ? 'saving'
      : state.saving === 'saved' && isAllSent
        ? 'saved'
        : 'savedHere';
  return (
    <Text testID="saving" size="sm" color="inkMuted">
      {t(key)}
    </Text>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { gap: space(4), padding: space(4), paddingBottom: space(8) },
  title: { gap: space(1) },
  bar: { flexDirection: 'row', gap: space(1), paddingTop: space(1) },
  part: { flex: 1, height: 6, borderRadius: radii.full, backgroundColor: colors.line },
  partDone: { backgroundColor: colors.primary },
  step: { gap: space(4) },
  buttons: { flexDirection: 'row', gap: space(3) },
  wide: { flex: 1 },
});

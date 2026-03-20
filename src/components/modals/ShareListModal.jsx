import React, { useEffect, useState } from 'react';
import styled from 'styled-components';
import { get, ref } from 'firebase/database';
import { db } from '../../firebase';
import Button from '../ui/Button';
import Input from '../ui/Input';

const Overlay = styled.div`
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  z-index: 2000;
  position: fixed;
  background-color: rgba(0, 0, 0, 0.7);
  padding-top: 2%;
`;

const ModalInner = styled.div`
  width: 95vw;
  max-width: 500px;
  position: relative;
  border-radius: 4px;
  margin: 0 auto;
  background-color: #ffffff;
  padding: 20px;
  box-sizing: border-box;
`;

const Title = styled.h3`
  margin: 0 0 15px 0;
  color: ${props => props.theme.mainDark};
`;

const MemberRow = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 5px 0;
  border-bottom: 1px solid ${props => props.theme.thinGray};
`;

const MemberEmail = styled.span`
  color: ${props => props.theme.mainGray};
  font-size: 14px;
`;

const ErrorText = styled.p`
  color: ${props => props.theme.error};
  font-size: 13px;
  margin: 5px 0;
`;

const RemoveBtn = styled.button`
  background: none;
  border: none;
  cursor: pointer;
  color: ${props => props.theme.error};
  font-size: 13px;
  padding: 2px 6px;
`;

function ShareListModal({ listId, listData, ownerId, onShare, onRemoveShare, onClose }) {
  const [email, setEmail] = useState('');
  const [members, setMembers] = useState([]);
  const [localError, setLocalError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const sharedWith = listData?.sharedWith ? Object.keys(listData.sharedWith) : [];

  useEffect(() => {
    const fetchMembers = async () => {
      const docs = await Promise.all(
        sharedWith.map(async uid => {
          const snap = await get(ref(db, `users/${uid}`));
          return { uid, email: snap.exists() ? snap.val().email : uid };
        })
      );
      setMembers(docs);
    };

    if (sharedWith.length > 0) {
      fetchMembers();
    } else {
      setMembers([]);
    }
  }, [listData]);

  const handleShare = async () => {
    if (!email.trim()) return;
    setLocalError(null);
    setSubmitting(true);
    try {
      await onShare(listId, email.trim());
      setEmail('');
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Overlay onClick={onClose}>
      <ModalInner onClick={e => e.stopPropagation()}>
        <Title>Zdieľať zoznam</Title>

        <div>
          <Input
            type="email"
            placeholder="e-mailová adresa"
            value={email}
            inputChanged={e => setEmail(e.target.value)}
          />
          {localError && <ErrorText>{localError}</ErrorText>}
          <Button visible clicked={handleShare} disabled={submitting}>
            Pozvať
          </Button>
        </div>

        {members.length > 0 && (
          <div style={{ marginTop: '15px' }}>
            <strong>Zdieľané s:</strong>
            {members.map(member => (
              <MemberRow key={member.uid}>
                <MemberEmail>{member.email}</MemberEmail>
                {member.uid !== ownerId && (
                  <RemoveBtn onClick={() => onRemoveShare(listId, member.uid)}>
                    Odobrať
                  </RemoveBtn>
                )}
              </MemberRow>
            ))}
          </div>
        )}

        <Button visible clicked={onClose} style={{ marginTop: '10px' }}>
          Zatvoriť
        </Button>
      </ModalInner>
    </Overlay>
  );
}

export default ShareListModal;

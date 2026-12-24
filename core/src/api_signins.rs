use super::{Core, CoreError, from_door};
use crate::door::{self, SignIn};

impl Core {
    pub fn sign_ins(&self) -> Result<Vec<SignIn>, CoreError> {
        let (door, token) = self.shared_session()?;
        self.door_said(door::sign_ins_at(&door, &token))
    }

    pub fn end_sign_in(&self, id: Option<&str>) -> Result<u64, CoreError> {
        let (door, token) = self.shared_session()?;
        self.door_said(door::end_sign_in_at(&door, &token, id))
    }

    fn shared_session(&self) -> Result<(String, String), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let door = door::id_of(&self.config()).map_err(from_door)?;
        Ok((door, self.door_token()?))
    }
}
